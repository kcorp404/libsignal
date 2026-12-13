// SPDX-License-Identifier: AGPL-3.0-only
import React, { useRef, useState, useEffect } from 'react';
import { CallingButton } from './desktop/ts/components/CallingButton.dom.tsx';
import { Btn, Icon, i18n, Avatar } from './browser.jsx';
import { at, direct, title, uid } from './model.mjs';
const stop = (stream) => stream?.getTracks().forEach((t) => t.stop());
async function gather(pc, desc) {
  await pc.setLocalDescription(desc);
  if (pc.iceGatheringState !== 'complete')
    await new Promise((done) => {
      const timer = setTimeout(done, 8000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          done();
        }
      };
    });
  const sdp = pc.localDescription.sdp;
  if (!sdp.includes('a=candidate:')) throw Error('No usable network path. Check the relay or try another network.');
  return sdp;
}
export class Calls {
  constructor(account, render, warn) {
    this.a = account;
    this.render = render;
    this.warn = warn;
  }
  paint() {
    this.render(this.c ? { ...this.c } : null);
  }
  init(target, cid, video, from) {
    if (direct(this.a.s, target).length > 3) throw Error('Calls support up to four people.');
    this.c = {
      target,
      cid,
      video,
      from,
      phase: from ? 'Incoming' : 'Calling',
      peers: new Map(),
      pending: new Set(direct(this.a.s, target)),
      muted: false,
    };
    const c = this.c;
    c.timer = setTimeout(() => {
      if (this.c === c && !c.since) {
        this.end();
        this.warn('Call timed out.');
      }
    }, 55000);
    this.paint();
    return c;
  }
  send(c, op, peer, data = {}) {
    return this.a.send(c.target, { type: 'call', op, cid: c.cid, ...data }, peer ? [peer] : undefined);
  }
  async begin(target, video) {
    if (this.c) return;
    const c = this.init(target, uid(), video);
    try {
      await this.media(c, video);
      if (this.c !== c) return;
      await this.send(c, 'invite', null, { video });
      await this.a.update((s) => s.calls.push({ target, time: Date.now(), video, id: c.cid }));
    } catch (e) {
      if (this.c === c) this.end();
      this.warn(e.message);
    }
  }
  async media(c, video) {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Microphone access requires a secure browser.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: video ? { width: { ideal: 640 }, height: { ideal: 360 } } : false,
    });
    if (this.c !== c) {
      stop(stream);
      return;
    }
    c.local = stream;
    c.video = video;
    c.config = await this.a.api('ice');
    if (this.c !== c) return;
    if (this.a.s.relay) c.config.iceTransportPolicy = 'relay';
    c.active = true;
    this.paint();
  }
  async accept(video) {
    const c = this.c;
    if (!c || c.phase !== 'Incoming') return;
    c.phase = 'Connecting';
    this.paint();
    try {
      await this.media(c, video);
      if (this.c !== c) return;
      await this.a.update((s) => {
        const row = s.calls.find((x) => x.id === c.cid);
        if (row) row.answered = true;
      });
      await this.send(c, 'ready');
    } catch (e) {
      if (this.c === c) this.end();
      this.warn(e.message);
    }
  }
  async signal(e, peer, target, time) {
    if (!direct(this.a.s, target).includes(peer) || typeof e.cid !== 'string' || e.cid.length > 50) return;
    if (e.op === 'invite') {
      if (Date.now() - time > 45000 || this.c || direct(this.a.s, target).length > 3) return;
      this.init(target, e.cid, !!e.video, peer);
      return;
    }
    const c = this.c;
    if (!c || c.target !== target || c.cid !== e.cid) return;
    if (e.op === 'end') {
      this.drop(c, peer);
      if (!c.pending.size || (!c.active && peer === c.from)) this.end(false);
      return;
    }
    if (!c.active || !c.config || !c.pending.has(peer)) return;
    try {
      if (e.op === 'ready' || e.op === 'ack') {
        if (e.op === 'ready') await this.send(c, 'ack', peer);
        if (this.a.me < peer && !c.peers.has(peer) && this.c === c) {
          const pc = this.connect(c, peer, true);
          const sdp = await gather(pc, await pc.createOffer());
          if (this.c === c) await this.send(c, 'offer', peer, { sdp });
        }
      } else if (e.op === 'offer' && this.a.me > peer && !c.peers.has(peer)) {
        const pc = this.connect(c, peer, false);
        await pc.setRemoteDescription({ type: 'offer', sdp: e.sdp });
        for (const tr of pc.getTransceivers()) {
          tr.direction = 'sendrecv';
          await tr.sender.replaceTrack(this.track(c, tr.receiver.track.kind));
        }
        const sdp = await gather(pc, await pc.createAnswer());
        if (this.c === c) await this.send(c, 'answer', peer, { sdp });
      } else if (e.op === 'answer') {
        const pc = c.peers.get(peer)?.pc;
        if (pc?.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: e.sdp });
      } else if (e.op === 'camera' && c.peers.has(peer)) {
        c.peers.get(peer).video = !!e.enabled;
        this.paint();
      }
    } catch (error) {
      if (this.c === c) {
        this.warn('Call setup failed. ' + error.message);
        this.end();
      }
    }
  }
  track(c, kind) {
    return kind === 'audio'
      ? c.local.getAudioTracks()[0]
      : c.screen?.getVideoTracks()[0] || c.local.getVideoTracks()[0] || null;
  }
  connect(c, peer, offer) {
    const pc = new RTCPeerConnection({ ...c.config, bundlePolicy: 'max-bundle' });
    const item = { pc, stream: new MediaStream(), video: false };
    c.peers.set(peer, item);
    pc.ontrack = ({ track }) => {
      item.stream.addTrack(track);
      this.paint();
    };
    pc.onconnectionstatechange = () => {
      if (this.c !== c) return;
      if (pc.connectionState === 'connected') {
        c.since ??= Date.now();
        c.phase = 'Connected';
        clearTimeout(c.timer);
        item.connected = true;
        this.send(c, 'camera', peer, { enabled: !!(c.video || c.screen) }).catch(() => {});
        this.paint();
      }
      if (pc.connectionState === 'disconnected') {
        clearTimeout(item.disconnect);
        item.disconnect = setTimeout(() => {
          if (this.c !== c || pc.connectionState !== 'disconnected') return;
          this.drop(c, peer);
          if (!c.pending.size) this.end();
        }, 12000);
      }
      if (pc.connectionState === 'failed') {
        this.drop(c, peer);
        if (!c.pending.size) {
          this.end();
          this.warn('Connection failed. Try relay-only calls in Settings.');
        }
      }
    };
    if (offer)
      for (const kind of ['audio', 'video']) pc.addTransceiver(this.track(c, kind) || kind, { direction: 'sendrecv' });
    this.paint();
    return pc;
  }
  drop(c, peer) {
    const item = c.peers.get(peer);
    if (item) {
      clearTimeout(item.disconnect);
      item.pc.onconnectionstatechange = null;
      item.pc.close();
      stop(item.stream);
    }
    c.peers.delete(peer);
    c.pending.delete(peer);
    this.paint();
  }
  mute() {
    const c = this.c;
    c.muted = !c.muted;
    c.local.getAudioTracks()[0].enabled = !c.muted;
    this.paint();
  }
  async toggle(screen) {
    const c = this.c;
    try {
      if (screen) {
        if (c.screen) {
          stop(c.screen);
          c.screen = null;
        } else {
          const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
          if (c !== this.c) {
            stop(stream);
            return;
          }
          c.screen = stream;
          stream.getVideoTracks()[0].onended = () => {
            if (this.c === c && c.screen === stream) this.toggle(true);
          };
        }
      } else if (c.video) {
        for (const t of c.local.getVideoTracks()) {
          t.stop();
          c.local.removeTrack(t);
        }
        c.video = false;
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        if (c !== this.c) {
          stop(stream);
          return;
        }
        c.local.addTrack(stream.getVideoTracks()[0]);
        c.video = true;
      }
      for (const { pc } of c.peers.values()) {
        const sender = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video')?.sender;
        if (sender) await sender.replaceTrack(this.track(c, 'video'));
      }
      this.paint();
      await this.send(c, 'camera', null, { enabled: !!(c.video || c.screen) });
    } catch (e) {
      this.warn(e.message);
      this.paint();
    }
  }
  end(notify = true) {
    const c = this.c;
    if (!c) return;
    this.c = null;
    clearTimeout(c.timer);
    stop(c.local);
    stop(c.screen);
    for (const peer of c.peers.keys()) this.drop(c, peer);
    if (notify) this.send(c, 'end').catch(() => {});
    this.paint();
  }
}
function Video({ stream, local, show, user }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.srcObject = stream;
    el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [stream, show]);
  return (
    <div className={local ? 'localCam' : 'remoteCam'}>
      <video ref={ref} autoPlay playsInline muted={!!local} className={show ? '' : 'hiddenVideo'} />
      {!show && <Avatar title={user} size={80} />}
      <span>{user}</span>
    </div>
  );
}
export function CallScreen({ engine, c, s }) {
  const [mini, setMini] = useState(false),
    [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const time = Math.floor((Date.now() - c.since) / 1000);
  const btn = (buttonType, fn) => <CallingButton buttonType={buttonType} i18n={i18n} onClick={fn} />;
  const incoming = c.phase === 'Incoming';
  const label = title(s, c.target);
  useEffect(() => {
    if (!incoming || at(s.chats, c.target)?.muted || !window.AudioContext) return;
    const ctx = new AudioContext();
    const play = () => {
      for (const [delay, freq] of [
        [0, 523.25],
        [0.17, 659.25],
        [0.34, 783.99],
      ]) {
        const start = ctx.currentTime + delay,
          osc = ctx.createOscillator(),
          amp = ctx.createGain();
        osc.frequency.value = freq;
        amp.gain.setValueAtTime(0, start);
        amp.gain.linearRampToValueAtTime(0.07, start + 0.02);
        amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.44);
        osc.connect(amp).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.46);
      }
    };
    play();
    const timer = setInterval(play, 2900);
    return () => {
      clearInterval(timer);
      ctx.close();
    };
  }, [incoming]);
  return (
    <section role="dialog" aria-label="Call" className={'call ' + (mini ? 'mini' : '')}>
      <header>
        <b>{label}</b>
        <span>
          {c.since
            ? Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')
            : c.phase + (incoming ? (c.video ? ' video call' : ' voice call') : '…')}
        </span>
        {btn(mini ? 'MAXIMIZE' : 'MINIMIZE', () => setMini(!mini))}
      </header>
      <div className="tiles">
        {!c.peers.size && (
          <div className="waiting">
            <Avatar title={label} size={80} />
            <h2>{label}</h2>
            {incoming && <p>From @{c.from}</p>}
          </div>
        )}
        {[...c.peers].map(([peer, item]) => (
          <Video key={peer} stream={item.stream} show={item.video} user={'@' + peer} />
        ))}
      </div>
      {c.local && (c.video || c.screen) && (
        <Video stream={c.screen || c.local} show user={c.screen ? 'Your screen' : 'You'} local />
      )}
      <footer>
        {incoming ? (
          <>
            <button className="decline" onClick={() => engine.end()}>
              Decline
            </button>
            <button className="accept" onClick={() => engine.accept(false)}>
              Answer
            </button>
            {c.video && (
              <button className="accept" onClick={() => engine.accept(true)}>
                Answer with video
              </button>
            )}
          </>
        ) : (
          <>
            {c.active && (
              <>
                {btn(c.muted ? 'AUDIO_OFF' : 'AUDIO_ON', () => engine.mute())}
                {btn(c.video ? 'VIDEO_ON' : 'VIDEO_OFF', () => engine.toggle(false))}
                {navigator.mediaDevices?.getDisplayMedia &&
                  btn(c.screen ? 'PRESENTING_ON' : 'PRESENTING_OFF', () => engine.toggle(true))}
              </>
            )}
            {btn('HANGUP_DIRECT', () => engine.end())}
          </>
        )}
      </footer>
    </section>
  );
}
