// SPDX-License-Identifier: AGPL-3.0-only
import { b64, random, credentials, hash, run, start } from './crypto.mjs';
const unpack = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ready = start('/pkg/received_bg.wasm');
const valid = (s) => typeof s === 'string' && /^[a-z][a-z0-9_]{2,23}$/.test(s);
const prefix = 'Received2:';
export const uid = () => crypto.randomUUID();
const string = (s, n = 12000) => typeof s === 'string' && s.length <= n;
export const at = (s, k) => (Object.hasOwn(s, k) ? s[k] : undefined);
export const title = (s, k) => at(s.chats, k)?.name || (k === s.me ? 'Note to Self' : '@' + k);
export const latest = (c) => c?.messages?.filter((m) => !m.expires || m.expires > Date.now()).at(-1);
export const direct = (s, id) => at(s.chats, id)?.members?.filter((n) => n !== s.me) || [id].filter((n) => n !== s.me);
export const initial = (s, id) => at(s.chats, id) ?? (s.chats[id] = { messages: [], time: 0 });
export const fingerprint = async (s, id) =>
  Array.from(await hash([s.me + ':' + s.bundle.id, id + ':' + at(s.chats, id).id].sort().join('|')), (n) =>
    n.toString(16).padStart(2, '0')
  )
    .join('')
    .match(/.{4}/g)
    .join(' ');
function trim(s) {
  s.stories = (s.stories || []).filter((m) => m.expires > Date.now()).slice(-40);
  s.calls = (s.calls || []).slice(-80);
  const all = Object.values(s.chats);
  for (const c of all) c.messages = c.messages.filter((m) => !m.expires || m.expires > Date.now()).slice(-100);
  const size = (x) => new TextEncoder().encode(JSON.stringify(x)).length;
  let n = size(s);
  if (n <= 438000) return;
  for (const [c, m] of all.flatMap((c) => c.messages.map((m) => [c, m])).sort((a, b) => a[1].time - b[1].time)) {
    if (n <= 438000) break;
    if (c.messages.length < 2) continue;
    c.messages.splice(c.messages.indexOf(m), 1);
    n -= size(m) + 1;
  }
  if (n > 449900) throw Error('Encrypted storage full. Remove a conversation.');
}
function apply(s, from, target, event, time, mine) {
  const c = initial(s, target);
  const { type, id, body, reply, file, ttl, ref, options } = event;
  if (!string(id, 70)) return;
  if (type === 'story') {
    if (string(body, 500) && time + 86400000 > Date.now())
      s.stories.push({ from, body, time, id, expires: time + 86400000 });
    return;
  }
  if (type === 'call') return;
  if (type === 'message') {
    if (!string(body) || c.messages.some((m) => m.id === id)) return;
    const msg = { id, from, body, time, mine };
    const f = event.forumCitation;
    if (
      f?.version === 1 &&
      string(f.thread, 36) &&
      /^(hq-[0-8]|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.test(f.thread) &&
      string(f.sub, 21) &&
      /^[a-zA-Z][a-zA-Z0-9_]+$/.test(f.sub) &&
      f.sub !== 'lounge' &&
      string(f.title, 250) &&
      string(f.author, 24) &&
      string(f.excerpt, 220) &&
      Number.isSafeInteger(f.count) &&
      f.count >= 0 &&
      Number.isSafeInteger(f.score)
    ) {
      const { version, thread, sub, title, author, excerpt, count, score } = f;
      msg.forumCitation = { version, thread, sub, title, author, excerpt, count, score };
    }
    if (string(reply, 250)) msg.reply = reply;
    if (Number.isInteger(ttl) && ttl > 0 && ttl <= 604800) msg.expires = time + ttl * 1000;
    if (file && string(file.name, 255) && string(file.key, 44) && string(file.id, 48) && string(file.mime, 100))
      msg.file = { name: file.name, key: file.key, id: file.id, mime: file.mime };
    if (Array.isArray(options) && options.length >= 2 && options.length <= 10 && options.every((x) => string(x, 90))) {
      msg.options = options;
      msg.votes = {};
    }
    c.messages.push(msg);
    c.time = time;
    c.archived = false;
    c.hidden = false;
    if (!mine) c.unread = (c.unread || 0) + 1;
  } else {
    const m = c.messages.find((m) => m.id === ref);
    if (!m) return;
    if (type === 'read' && m.mine && !mine) m.read = true;
    if (type === 'edit' && m.from === from && string(body) && !m.deleted) {
      m.body = body;
      m.edited = true;
    }
    if (type === 'delete' && m.from === from) c.messages = c.messages.filter((x) => x !== m);
    if (type === 'react' && string(body, 16)) {
      m.reacts ??= {};
      m.reacts[from] = body;
    }
    if (type === 'vote' && m.options && Number.isInteger(event.index) && m.options[event.index])
      m.votes[from] = event.index;
  }
}
export class Account {
  constructor(onChange, onEvent, onLock) {
    this.onChange = onChange;
    this.onEvent = onEvent;
    this.onLock = onLock;
    this.pending = Promise.resolve();
    this.online = true;
  }
  async api(op, fields = {}) {
    const res = await fetch('/api/' + op, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.key ? { Authorization: 'Bearer ' + this.key.token } : {}),
      },
      body: JSON.stringify({ ...fields, user: this.me }),
    });
    const result = await res.json().catch(() => ({ error: 'Service unavailable. Please retry.' }));
    if (!res.ok) {
      if (res.status === 401 && this.key) this.onLock();
      throw Error(result.error || 'Try again.');
    }
    return result;
  }
  async enter(user, words, create) {
    await ready;
    this.me = user.toLowerCase();
    const key = await credentials(this.me, words);
    if (create) {
      const { keys, bundle } = run('generate');
      this.s = { keys, bundle, chats: {}, me: this.me, calls: [], stories: [] };
      this.version = 0;
      await this.api('register', { vault: await key.seal(this.s, 0), bundle, pub: key.pub, tokenHash: key.tokenHash });
    } else {
      const { challenge } = await this.api('challenge');
      const { vault, version } = await this.api('login', { sig: key.proof(challenge), tokenHash: key.tokenHash });
      this.s = await key.open(vault, version);
      this.version = version;
      this.s.me = this.me;
      this.s.calls ??= [];
      this.s.stories ??= [];
      for (const [name, c] of Object.entries(this.s.chats))
        for (const m of c.messages) {
          m.id ??= uid();
          m.from ??= m.mine ? this.me : name;
        }
    }
    key.forget();
    this.key = key;
    trim(this.s);
    this.onChange(this.s);
  }
  serialize(fn) {
    const next = this.pending.then(fn);
    this.pending = next.catch(() => {});
    return next;
  }
  async commit(next, items = [], ack = []) {
    trim(next);
    const { version } = await this.api(items.length ? 'batch' : 'save', {
      items,
      ack,
      version: this.version,
      vault: await this.key.seal(next, this.version + 1),
    });
    this.version = version;
    this.s = next;
    this.onChange(next);
  }
  update(fn) {
    return this.serialize(async () => {
      const next = structuredClone(this.s);
      fn(next);
      await this.commit(next);
    });
  }
  async lookup(name) {
    if (name === this.me) return;
    if (!valid(name)) throw Error('Enter a valid username.');
    const { bundle } = await this.api('lookup', { peer: name });
    const c = at(this.s.chats, name);
    if (c?.id && c.id !== bundle.id) throw Error('Identity changed. Check fingerprints.');
    return bundle;
  }
  async open(names, group) {
    names = [...new Set(names.filter((n) => n !== this.me))];
    if (group && (names.length < 2 || names.length > 7)) throw Error('Add 2–7 other members.');
    const bundles = await Promise.all(names.map((n) => this.lookup(n)));
    const id = group ? '#' + uid() : names[0] || this.me;
    await this.update((s) => {
      names.forEach((n, i) => {
        const c = initial(s, n);
        c.id = bundles[i].id;
        if (group && !c.time) c.hidden = true;
      });
      const c = initial(s, id);
      c.time ||= Date.now();
      c.hidden = false;
      c.archived = false;
      if (group) {
        c.name = group;
        c.members = [...names, s.me].sort();
      }
    });
    return id;
  }
  send(target, e, only) {
    return this.serialize(async () => {
      const s = structuredClone(this.s),
        c = initial(s, target);
      if (c.blocked) throw Error('Unblock this contact first.');
      const peers = only || direct(s, target);
      const event = { ...e, id: uid() };
      if (c.members) event.group = { id: target, name: c.name, members: c.members };
      const items = await Promise.all(
        peers.map(async (peer) => {
          const remote = initial(s, peer);
          if (remote.blocked) throw Error('A member is blocked.');
          const bundle = remote.session ? { id: remote.id } : await this.lookup(peer);
          remote.id = bundle.id;
          const { session, cipher, kind } = run({
            me: s.me,
            keys: s.keys,
            peer,
            session: remote.session,
            bundle,
            body: prefix + JSON.stringify(event),
          });
          remote.session = session;
          return { peer, cipher, kind };
        })
      );
      apply(s, s.me, target, event, Date.now(), true);
      await this.commit(s, items);
    });
  }
  poll() {
    if (this.syncing || !this.key) return;
    this.syncing = true;
    return this.serialize(async () => {
      const data = await this.api('poll', { version: this.version });
      if (!this.online) {
        this.online = true;
        this.onChange({ ...this.s });
      }
      if (data.vault) {
        this.s = await this.key.open(data.vault, data.version);
        this.version = data.version;
        this.onChange(this.s);
      }
      if (!data.queue.length) return;
      const s = structuredClone(this.s),
        events = [];
      for (const m of data.queue) {
        try {
          const from = m.from;
          if (!valid(from)) continue;
          let c = at(s.chats, from);
          if (c?.blocked || (c?.id && c.id !== m.identity) || (!c && Object.keys(s.chats).length >= 32)) continue;
          const { session, body } = run({
            me: s.me,
            peer: from,
            keys: s.keys,
            bundle: { id: m.identity },
            session: c?.session,
            kind: m.kind,
            cipher: m.cipher,
          });
          c = initial(s, from);
          c.id = m.identity;
          c.session = session;
          const event = body.startsWith(prefix)
            ? JSON.parse(body.slice(prefix.length))
            : { type: 'message', body, id: m.id };
          let target = from;
          if (event.group) {
            const { id, name, members } = event.group;
            if (
              !string(id, 40) ||
              !/^#[0-9a-f-]{36}$/.test(id) ||
              !string(name, 48) ||
              !Array.isArray(members) ||
              members.length > 8 ||
              !members.every(valid) ||
              !members.includes(from) ||
              !members.includes(s.me) ||
              new Set(members).size !== members.length
            )
              continue;
            const g = initial(s, id);
            if ((g.members && JSON.stringify(g.members) !== JSON.stringify(members)) || g.blocked) continue;
            g.members = members;
            g.name = name;
            target = id;
            if (!c.time) c.hidden = true;
          }
          if (event.type === 'call' && (!string(event.cid, 50) || !string(event.op, 20))) continue;
          if (event.type === 'call' && event.op === 'invite') {
            s.calls.push({ target, from, time: m.time, incoming: true, video: !!event.video, id: event.cid });
            if (!c.time) c.time = m.time;
          }
          apply(s, from, target, event, m.time, false);
          events.push([event, from, target, m.time]);
        } catch {
          events.push([{ type: 'failed' }, m.from, m.from, m.time]);
        }
      }
      await this.commit(
        s,
        [],
        data.queue.map((x) => x.id)
      );
      for (const args of events) this.onEvent(...args);
    })
      .catch((e) => {
        this.online = false;
        this.onChange({ ...this.s });
        if (e.message.includes('storage')) this.onEvent({ type: 'failed' });
      })
      .finally(() => {
        this.syncing = false;
      });
  }
  async upload(file) {
    if (!file.size || file.size > 8388608) throw Error('Choose a file from 1 byte to 8 MB.');
    const secret = random(32),
      iv = random(12),
      key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt']);
    const data = new Uint8Array(file.size + 28);
    data.set(iv);
    data.set(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await file.arrayBuffer())), 12);
    const { id } = await this.api('upload', { data: b64(data) });
    return { name: file.name.slice(0, 250), mime: file.type.slice(0, 99), key: b64(secret), id };
  }
  async download(file) {
    const key = await crypto.subtle.importKey('raw', unpack(file.key), 'AES-GCM', false, ['decrypt']);
    const data = unpack((await this.api('download', { id: file.id })).data);
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12));
    return URL.createObjectURL(
      new Blob([bytes], {
        type: /^(image\/(png|jpeg|webp|gif)|audio\/(webm|mpeg|ogg|mp4)|video\/(webm|mp4))$/.test(file.mime)
          ? file.mime
          : 'application/octet-stream',
      })
    );
  }
}
