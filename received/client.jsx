// SPDX-License-Identifier: AGPL-3.0-only
import React, { useState as use, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Account, at, title, latest, fingerprint } from './model.mjs';
import { fresh } from './crypto.mjs';
import { Forums, CiteDialog, Citation } from './Forums.jsx';
import { Calls, CallScreen } from './calls.jsx';
import { Icon, Btn, Avatar, i18n } from './browser.jsx';
import {
  Setup,
  Desktop,
  Row,
  Header,
  Dialog,
  TextComposer,
  Timeline,
  MessageTimestamp,
  NavSidebarEmpty,
  NavSidebarSearchHeader,
  SearchInput,
} from './shell.jsx';
const warn = (detail) => window.dispatchEvent(new CustomEvent('errorToast', { detail }));
const attempt = (p) => p.catch((e) => warn(e.message));
const footer = (
  <>
    <a href="https://github.com/kcorp404/libsignal/tree/codex/received/received" target="_blank" rel="noreferrer">
      Source code
    </a>{' '}
    ·{' '}
    <a href="/credits.txt" target="_blank">
      Licenses
    </a>
  </>
);
function Help() {
  return (
    <article>
      <h3>Your account</h3>
      <p>
        Save your username and 16 words offline. There is no reset. Refreshing locks the app. Signing in ends any
        earlier session.
      </p>
      <h3>Privacy</h3>
      <p>
        Messages and files are encrypted in your browser. The service sees delivery metadata. Compare fingerprints
        separately. Use relay-only calls in Settings to hide your IP from callers.
      </p>
      <h3>Experimental service</h3>
      <p>
        This independent app is unaudited. Only Received accounts can communicate here. Hosting may stop on March 12,
        2027 or earlier. Files expire after seven days. History is limited to 100 messages per chat and may be trimmed
        sooner.
      </p>
      {footer}
    </article>
  );
}
function Login({ a }) {
  const [login, mode] = use(false),
    [user, set] = use(''),
    [words, save] = use(''),
    [secret, enter] = use(''),
    [error, err] = use(''),
    [busy, wait] = use(false),
    [help, show] = use(false);
  function reset() {
    save('');
    enter('');
    err('');
  }
  async function submit(e) {
    e.preventDefault();
    err('');
    if (!words && !login) {
      save(fresh());
      return;
    }
    wait(true);
    try {
      await a.enter(user, login ? secret : words, !login);
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <Setup
      name="Received"
      heading={words ? 'Save your 16-word key' : login ? 'Sign in to Received' : 'Welcome to Received'}
      subtitle={
        words
          ? 'Keep these words in order. If you lose them, there is no way to recover your account.'
          : login
            ? 'Enter your username and private key.'
            : 'Choose a username to start messaging and calling. No phone number or email needed.'
      }
      back={words && !busy ? reset : undefined}
      help={<Btn label="How it works" symbol="circle-help" onClick={() => show(true)} />}
      actions={[
        !words ? (
          <button
            className="link"
            disabled={busy}
            id="switch"
            onClick={() => {
              reset();
              mode(!login);
            }}
          >
            {login ? 'Create account' : 'Sign in'}
          </button>
        ) : (
          <button
            className="link"
            onClick={() =>
              attempt(navigator.clipboard.writeText(words).then(() => warn('Copied. Keep your clipboard private.')))
            }
          >
            Copy key
          </button>
        ),
        <button className="primary" disabled={busy} form="entry">
          {busy ? 'Please wait…' : words ? 'Create account' : login ? 'Sign in' : 'Continue'}
        </button>,
      ]}
      footer={footer}
    >
      <form id="entry" onSubmit={submit}>
        {words ? (
          <>
            <ol>
              {words.split(' ').map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ol>
            <label className="check">
              <input type="checkbox" required />I saved the key for @{user.toLowerCase()}
            </label>
          </>
        ) : (
          <>
            <label className="input">
              <span>@</span>
              <input
                id="user"
                placeholder="Username"
                aria-label="Username"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                value={user}
                onChange={(e) => set(e.target.value)}
                required
                pattern="[a-zA-Z][a-zA-Z0-9_]{2,23}"
                maxLength={24}
                title="3–24 letters, numbers or underscores. Start with a letter."
              />
            </label>
            {login ? (
              <textarea
                id="secret"
                required
                value={secret}
                onChange={(e) => enter(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                placeholder="16-word key"
                rows={4}
              />
            ) : (
              <small>3–24 characters, starting with a letter</small>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
      {help && (
        <Dialog name="About Received" close={() => show(false)}>
          <Help />
        </Dialog>
      )}
    </Setup>
  );
}
function FileView({ file, a }) {
  const [src, set] = use('');
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src]
  );
  if (!src)
    return (
      <button className="file" onClick={() => attempt(a.download(file).then(set))}>
        <Icon name="download" />
        {file.name}
      </button>
    );
  const type = file.mime.split('/')[0];
  return (
    <div className="media">
      {type === 'image' ? (
        <img alt={file.name} src={src} />
      ) : type === 'video' ? (
        <video controls src={src} />
      ) : type === 'audio' ? (
        <audio controls src={src} />
      ) : null}
      <a href={src} download={file.name}>
        <Icon name="download" /> {file.name}
      </a>
    </div>
  );
}
function Composer({ a, c, reply, clear, send, open }) {
  const [record, setRec] = use(false),
    [busy, loading] = use(false);
  const input = useRef(),
    rec = useRef();
  useEffect(
    () => () => {
      if (rec.current) {
        rec.current.onstop = null;
        rec.current.stream.getTracks().forEach((t) => t.stop());
      }
    },
    []
  );
  async function attach(file) {
    if (!file || busy) return;
    loading(true);
    try {
      const f = await a.upload(file);
      await send({ type: 'message', body: '', file: f, ttl: c.ttl });
    } catch (e) {
      warn(e.message);
    } finally {
      loading(false);
    }
  }
  async function voice() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!input.current || rec.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = (rec.current = new MediaRecorder(stream)),
        chunks = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRec(false);
        rec.current = null;
        const mime = r.mimeType.split(';')[0];
        if (chunks.length && !r.discard)
          attach(new File(chunks, 'Voice message.' + mime.split('/')[1], { type: mime }));
      };
      r.start();
      setRec(true);
      setTimeout(() => {
        if (r.state === 'recording') r.stop();
      }, 120000);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      warn('Microphone unavailable. ' + e.message);
    }
  }
  return (
    <>
      {reply && (
        <div className="notice">
          Replying to {reply}
          <Btn label="Cancel reply" symbol="x" onClick={clear} />
        </div>
      )}
      {busy && <div className="notice">Encrypting and sending…</div>}
      <input
        hidden
        type="file"
        ref={input}
        onChange={(e) => {
          attach(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {record ? (
        <div className="notice">
          Recording voice message…
          <button
            className="link"
            onClick={() => {
              rec.current.discard = true;
              rec.current.stop();
            }}
          >
            Discard
          </button>
          <button className="primary" onClick={() => rec.current.stop()}>
            Send
          </button>
        </div>
      ) : (
        <TextComposer
          focusKey={reply}
          send={async (body) => {
            await send({ type: 'message', body, reply, ttl: c.ttl });
            clear();
          }}
          extra={
            <>
              <Btn label="Attach file" symbol="plus" onClick={() => input.current.click()} />
              <Btn label="Cite thread" symbol="quote" onClick={() => open('Cite thread')} />
              <Btn label="Create poll" symbol="chart-no-axes-column" onClick={() => open('Poll')} />
            </>
          }
          voice={<Btn label="Record voice message" symbol="mic" onClick={voice} />}
        />
      )}
    </>
  );
}
function Messenger({ a, s, engine, call }) {
  const [tab, change] = use(location.hash.startsWith('#forums') ? 'Forums' : 'Chats'),
    [share, setShare] = use(null),
    [origin, setOrigin] = use(''),
    [active, pick] = use(''),
    [q, query] = use(''),
    [filter, find] = use(null),
    [modal, show] = use(''),
    [error, err] = use(''),
    [busy, wait] = use(false),
    [archive, arch] = use(false),
    [chosen, select] = use(null),
    [reply, respond] = use(''),
    [code, display] = use(''),
    [, refresh] = use(0);
  const c = at(s.chats, active),
    chats = Object.entries(s.chats)
      .filter(([, v]) => !v.hidden)
      .sort(([, x], [, y]) => Number(!!y.pinned) - Number(!!x.pinned) || y.time - x.time);
  const norm = q.toLowerCase().replace(/^@/, '');
  const shown = chats.filter(
    ([k, v]) =>
      !!v.archived === archive &&
      (title(s, k).toLowerCase().includes(norm) || v.messages.some((m) => m.body.toLowerCase().includes(norm)))
  );
  const send = (e) => a.send(active, e);
  function open(name) {
    err('');
    show(name);
  }
  function choose(id) {
    if (location.hash.startsWith('#forums')) history.replaceState(null, '', location.pathname);
    setOrigin('');
    pick(id);
    find(null);
    respond('');
    open('');
    change('Chats');
  }
  function forum(thread = '', back = '') {
    pick('');
    find(null);
    respond('');
    close();
    query('');
    arch(false);
    setOrigin(back);
    change('Forums');
    location.hash = 'forums' + (thread ? '/thread/' + thread : '');
  }
  useEffect(() => {
    function route() {
      if (location.hash.startsWith('#forums')) {
        change('Forums');
        pick('');
        close();
      } else if (tab === 'Forums') choose(origin);
    }
    window.addEventListener('hashchange', route);
    return () => window.removeEventListener('hashchange', route);
  }, [tab, origin]);
  function to(t) {
    if (t === 'Forums') return forum();
    if (t === 'Chats' && origin) return choose(origin);
    choose('');
    change(t);
    query('');
    arch(false);
  }
  function update(fn) {
    return a.update((next) => fn(next.chats[active]));
  }
  function close() {
    open('');
  }
  const start = (video) => attempt(engine.begin(active, video));
  useEffect(() => {
    const tick = () => a.poll();
    tick();
    const t = setInterval(tick, 1900),
      r = setInterval(() => refresh((n) => n + 1), 10000);
    document.addEventListener('visibilitychange', tick);
    const keys = (e) => {
      if (e.key === 'Escape' && !modal && tab !== 'Forums') {
        if (filter !== null) find(null);
        else choose('');
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        open('New chat');
      }
      if (active && active !== s.me && e.altKey && e.shiftKey && ['c', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        start(e.key.toLowerCase() === 'y');
      }
    };
    window.addEventListener('keydown', keys);
    return () => {
      clearInterval(t);
      clearInterval(r);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('keydown', keys);
    };
  }, [active, modal, filter, tab]);
  useEffect(() => {
    if (c?.unread) {
      const last = latest(c);
      attempt(update((x) => (x.unread = 0)));
      if (last && !last.mine && !c.members && s.receipts !== false) attempt(send({ type: 'read', ref: last.id }));
    }
  }, [active, c?.unread]);
  useEffect(() => {
    if (modal === 'Fingerprint' && c) fingerprint(s, active).then(display);
  }, [modal]);
  useEffect(() => {
    document.body.classList.toggle('dark-theme', !!s.dark);
  }, [s.dark]);
  async function run(fn) {
    wait(true);
    err('');
    try {
      await fn();
      close();
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  function form(fn, children, label) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          run(() => fn(data));
        }}
      >
        {children}
        <button className="primary" disabled={busy}>
          {busy ? 'Please wait…' : label}
        </button>
      </form>
    );
  }
  const button = (text, fn, sym) => (
    <button className="item" onClick={fn}>
      {sym && <Icon name={sym} />}
      {text}
    </button>
  );
  const names = (str) =>
    str
      .toLowerCase()
      .replaceAll('@', '')
      .trim()
      .split(/[,\s]+/);
  const self = active === s.me,
    name = title(s, active);
  const chatList = (
    <>
      <NavSidebarSearchHeader>
        <SearchInput
          i18n={i18n}
          value={q}
          onChange={(e) => query(e.target.value)}
          onClear={() => query('')}
          placeholder="Search"
        />
      </NavSidebarSearchHeader>
      <div className="module-conversation-list">
        {shown.map(([id, v]) => (
          <Row
            key={id}
            id={id}
            selected={id === active}
            self={id === s.me}
            group={!!v.members}
            name={title(s, id)}
            time={v.time}
            count={v.unread}
            text={
              (v.pinned ? '📌 ' : '') +
              (v.blocked ? 'Blocked' : latest(v)?.body || latest(v)?.file?.name || 'No messages')
            }
            onClick={() => choose(id)}
          />
        ))}
        {!shown.length && (
          <NavSidebarEmpty
            title={q ? 'No results' : 'No chats yet'}
            subtitle={q ? 'Try another name or message.' : 'Use the compose button above to start a conversation.'}
          />
        )}
        {!archive && chats.some(([, v]) => v.archived) && button('Archived chats', () => arch(true), 'archive')}
      </div>
      <button className="me" onClick={() => to('Settings')}>
        <Avatar title={'@' + s.me} size={32} />@{s.me}
        <small id="status">{a.online ? 'Connected' : 'Reconnecting…'}</small>
      </button>
    </>
  );
  const side =
    tab === 'Chats' ? (
      chatList
    ) : tab === 'Calls' ? (
      <div className="module-conversation-list">
        {[...s.calls].reverse().map((v, i) => (
          <Row
            key={i}
            name={title(s, v.target)}
            time={v.time}
            text={
              (v.incoming ? (v.answered ? 'Incoming' : 'Missed') : 'Outgoing') +
              (v.video ? ' video call' : ' voice call')
            }
            onClick={() => {
              if (at(s.chats, v.target)) choose(v.target);
              else warn('Open a new chat to call back.');
            }}
          />
        ))}
        {!s.calls.length && <NavSidebarEmpty title="No recent calls" subtitle="Start a call from a conversation." />}
      </div>
    ) : tab === 'Stories' ? (
      <div className="panel">
        {button('Create a story', () => open('Post story'), 'plus')}
        <p>Share a text story with selected usernames for 24 hours.</p>
      </div>
    ) : (
      <div className="panel">
        {button(
          'Copy username',
          () => attempt(navigator.clipboard.writeText('@' + s.me).then(() => warn('Copied'))),
          'copy'
        )}
        {button('About Received', () => open('About'), 'circle-help')}
        {button('Sign out', () => open('Sign out'), 'log-out')}
      </div>
    );
  const settings = (
    <div className="panel detail">
      <Avatar title={'@' + s.me} size={80} />
      <h2>@{s.me}</h2>
      <p>Received · Experimental</p>
      {[
        ['dark', 'Dark theme'],
        ['relay', 'Always relay calls'],
        ['receipts', 'Send read receipts'],
        ['notify', 'Desktop notifications'],
      ].map(([k, text]) => (
        <label className="check" key={k}>
          <input
            type="checkbox"
            checked={k === 'receipts' ? s[k] !== false : !!s[k]}
            onChange={async (e) => {
              const value = e.target.checked;
              if (
                value &&
                k === 'notify' &&
                (!window.Notification || (await Notification.requestPermission()) !== 'granted')
              )
                return warn('Enable notifications in browser settings.');
              attempt(a.update((n) => (n[k] = value)));
            }}
          />
          {text}
        </label>
      ))}
      <p>Relaying hides your IP from the other caller. Calls require an open tab. Keep your private key safe.</p>
      {footer}
    </div>
  );
  const messages =
    c?.messages.filter(
      (m) => (!m.expires || m.expires > Date.now()) && (!filter || m.body.toLowerCase().includes(filter.toLowerCase()))
    ) || [];
  const content =
    tab === 'Settings' ? (
      settings
    ) : tab === 'Stories' ? (
      <div className="panel detail">
        <h2>Stories</h2>
        {s.stories
          .filter((x) => x.expires > Date.now())
          .reverse()
          .map((m) => (
            <article className="story" key={m.id}>
              <b>@{m.from}</b>
              <p>{m.body}</p>
              <small>{new Date(m.time).toLocaleString()}</small>
            </article>
          ))}
        {!s.stories.some((x) => x.expires > Date.now()) && <p>No recent stories</p>}
      </div>
    ) : !c ? (
      <div className="blank">
        <img src="/mark.svg" width="82" alt="" />
        <h2>Received</h2>
        <p>Message and call other Received users.</p>
        <button className="primary" onClick={() => open('New chat')}>
          New chat
        </button>
        <small>
          <Icon name="lock-keyhole" /> End-to-end encrypted
        </small>
        <button className="fr-launch" onClick={() => forum()}>
          <Icon name="messages-square" /> Forums In Received
        </button>
      </div>
    ) : (
      <>
        <Header
          name={name}
          group={!!c.members}
          sub={c.members ? c.members.length + ' members' : c.ttl ? 'Disappearing messages on' : ''}
          back={() => choose('')}
          info={() => open('Chat settings')}
          call={self || c.blocked ? null : start}
        >
          <Btn label="Search messages" symbol="search" onClick={() => find(filter === null ? '' : null)} />
          <Btn label="Chat settings" symbol="more" onClick={() => open('Chat settings')} />
        </Header>
        {filter !== null && (
          <SearchInput
            i18n={i18n}
            value={filter}
            onChange={(e) => find(e.target.value)}
            onClear={() => find(null)}
            placeholder="Search in chat"
          />
        )}
        {!messages.length && (
          <div className="hero">
            <Avatar title={name} size={80} conversationType={c.members ? 'group' : 'direct'} />
            <h2>{name}</h2>
            <p>
              {filter
                ? 'No matching messages'
                : self
                  ? 'Your private notes'
                  : c.members
                    ? c.members.map((x) => '@' + x).join(', ')
                    : 'End-to-end encrypted'}
            </p>
          </div>
        )}
        <Timeline
          key={'timeline:' + active}
          messages={messages}
          render={(m) => (
            <div className={'line ' + (m.mine ? 'mine' : '')}>
              <div
                className="bubble"
                onContextMenu={(e) => {
                  e.preventDefault();
                  select(m);
                  open('Message');
                }}
              >
                {c.members && !m.mine && <b>@{m.from}</b>}
                {m.reply && <blockquote>{m.reply}</blockquote>}
                {m.file && <FileView file={m.file} a={a} />}
                {m.forumCitation ? (
                  <Citation data={m.forumCitation} onOpen={() => forum(m.forumCitation.thread, active)} />
                ) : (
                  <span dir="auto">{m.body}</span>
                )}
                {m.options?.map((opt, index) => (
                  <button
                    className="option"
                    key={index}
                    onClick={() => attempt(send({ type: 'vote', ref: m.id, index }))}
                  >
                    {m.votes[s.me] === index ? '✓ ' : ''}
                    {opt} · {Object.values(m.votes).filter((n) => n === index).length}
                  </button>
                ))}
                <span className="timestamp">
                  {m.edited ? 'Edited · ' : ''}
                  {m.expires ? '◷ ' : ''}
                  <MessageTimestamp timestamp={m.time} i18n={i18n} />
                  {m.mine && !self && <Icon name={m.read ? 'check-check' : 'check'} />}
                </span>
                {m.reacts && <div>{Object.values(m.reacts).join(' ')}</div>}
              </div>
              <Btn
                label="Message actions"
                symbol="more"
                onClick={() => {
                  select(m);
                  open('Message');
                }}
              />
            </div>
          )}
        />
        {c.blocked ? (
          <button className="primary" onClick={() => attempt(update((x) => (x.blocked = false)))}>
            Unblock
          </button>
        ) : (
          <Composer
            key={'composer:' + active}
            a={a}
            c={c}
            reply={reply}
            clear={() => respond('')}
            send={send}
            open={open}
          />
        )}
      </>
    );
  return (
    <>
      <Desktop
        tab={tab}
        setTab={to}
        counts={{ chats: chats.reduce((n, [, v]) => n + (v.unread || 0), 0) }}
        title={archive ? 'Archived' : tab}
        back={archive ? () => arch(false) : null}
        reading={!!c}
        actions={
          tab === 'Chats' || tab === 'Calls' ? (
            <Btn id="new" label="New chat" symbol="edit" onClick={() => open('New chat')} />
          ) : null
        }
        forums={
          tab === 'Forums' ? (
            <Forums
              a={a}
              me={s.me}
              dm={(user) => attempt(a.open([user]).then(choose))}
              back={origin ? () => choose(origin) : null}
              share={(post) => {
                setShare(post);
                open('Send to chat');
              }}
            />
          ) : null
        }
        side={side}
      >
        {content}
      </Desktop>
      {modal && (
        <Dialog name={modal} close={close}>
          {(modal === 'Cite thread' || modal === 'Send to chat') && (
            <CiteDialog
              a={a}
              s={s}
              chats={chats}
              active={active}
              initial={modal === 'Cite thread' ? null : share}
              busy={busy}
              send={(data, dest, person) =>
                run(async () => {
                  const k = dest || (await a.open(person ? [person] : []));
                  await a.send(k, {
                    type: 'message',
                    body: 'r/' + data.sub + ' · ' + data.title,
                    forumCitation: data,
                    ttl: at(a.s.chats, k)?.ttl,
                    reply: active === k ? reply : undefined,
                  });
                  if (active === k) respond('');
                  else choose(k);
                })
              }
            />
          )}
          {modal === 'New chat' && (
            <>
              {button('New group', () => open('New group'), 'users')}
              {button('Note to Self', () => run(async () => choose(await a.open([]))), 'note')}
              {form(
                async (d) => choose(await a.open([d.names.trim().toLowerCase().replace(/^@/, '')])),
                <input
                  id="peer"
                  name="names"
                  autoFocus
                  autoComplete="off"
                  placeholder="Username"
                  aria-label="Username"
                  required
                />,
                'Open chat'
              )}
            </>
          )}
          {modal === 'New group' &&
            form(
              async (d) => choose(await a.open(names(d.names), d.group.trim())),
              <>
                <input required name="group" maxLength={48} pattern=".*\S.*" placeholder="Group name" />
                <input required name="names" placeholder="Usernames, separated by commas" />
                <small>
                  2–7 other members. Send a message to introduce the group. Calls support up to four people.
                </small>
              </>,
              'Create group'
            )}
          {modal === 'Post story' &&
            form(
              (d) => {
                const peers = [...new Set(names(d.names))];
                if (peers.includes(s.me) || peers.length > 7) throw Error('Choose up to 7 other people.');
                return a.send(peers[0], { type: 'story', body: d.body }, peers);
              },
              <>
                <textarea name="body" required maxLength={500} placeholder="Your story" />
                <input name="names" required placeholder="Share with usernames, separated by commas" />
              </>,
              'Share for 24 hours'
            )}
          {modal === 'Poll' &&
            form(
              (d) => {
                const options = d.options
                  .split('\n')
                  .map((x) => x.trim())
                  .filter(Boolean);
                if (options.length < 2 || options.length > 10 || options.some((x) => x.length > 90))
                  throw Error('Use 2–10 options up to 90 characters each.');
                return send({ type: 'message', body: d.body, options });
              },
              <>
                <input required name="body" placeholder="Question" maxLength={300} />
                <textarea required name="options" maxLength={800} placeholder="One option per line (2–10)" />
              </>,
              'Send poll'
            )}
          {modal === 'About' && <Help />}
          {modal === 'Sign out' && (
            <>
              <p>Have your 16 words ready to sign back in.</p>
              {button(
                'Sign out',
                () => {
                  engine.end();
                  a.api('logout').finally(() => location.reload());
                },
                'log-out'
              )}
            </>
          )}
          {modal === 'Chat settings' && c && (
            <>
              {c.members ? (
                <p>{c.members.map((n) => '@' + n).join(', ')}</p>
              ) : (
                !self && button('Compare fingerprints', () => open('Fingerprint'), 'shield-check')
              )}
              {button(c.pinned ? 'Unpin' : 'Pin chat', () => run(() => update((x) => (x.pinned = !x.pinned))), 'pin')}
              {button(
                c.archived ? 'Unarchive' : 'Archive',
                () =>
                  run(async () => {
                    await update((x) => (x.archived = !x.archived));
                    choose('');
                  }),
                'archive'
              )}
              {button(
                c.muted ? 'Unmute' : 'Mute notifications',
                () => run(() => update((x) => (x.muted = !x.muted))),
                'bell-off'
              )}
              {!self &&
                button(
                  c.blocked ? 'Unblock' : 'Block',
                  () => run(() => update((x) => (x.blocked = !x.blocked))),
                  'ban'
                )}
              <label className="item">
                Disappearing texts
                <select
                  value={c.ttl || 0}
                  onChange={(e) => {
                    const n = +e.target.value;
                    run(() => update((x) => (x.ttl = n)));
                  }}
                >
                  {[
                    [0, 'Off'],
                    [30, '30 sec'],
                    [300, '5 min'],
                    [3600, '1 hour'],
                    [86400, '1 day'],
                  ].map(([v, k]) => (
                    <option key={v} value={v}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              {button('Delete chat', () => open('Delete chat'), 'trash-2')}
            </>
          )}
          {modal === 'Fingerprint' && (
            <>
              <p>Compare these digits with {name} on another trusted channel. Stop if they differ.</p>
              <code>{code}</code>
            </>
          )}
          {modal === 'Delete chat' && (
            <>
              <p>Remove your history and saved fingerprint for {name}? Other participants keep their copy.</p>
              {button(
                'Delete from my account',
                () =>
                  run(async () => {
                    await a.update((n) => delete n.chats[active]);
                    choose('');
                  }),
                'trash-2'
              )}
            </>
          )}
          {modal === 'Message' && chosen && (
            <>
              <div className="reactions">
                {['❤️', '👍', '👎', '😂', '😮', '😢'].map((body) => (
                  <button
                    key={body}
                    onClick={() =>
                      run(() =>
                        send({ type: 'react', ref: chosen.id, body: chosen.reacts?.[s.me] === body ? '' : body })
                      )
                    }
                  >
                    {body}
                  </button>
                ))}
              </div>
              {button(
                'Reply',
                () => {
                  respond((chosen.body || chosen.file?.name || 'Message').slice(0, 240));
                  close();
                },
                'reply'
              )}
              {button('Copy', () => run(() => navigator.clipboard.writeText(chosen.body)), 'copy')}
              {button('Forward', () => open('Forward'), 'forward')}
              {chosen.mine && !chosen.forumCitation && chosen.body && button('Edit', () => open('Edit'), 'pencil')}
              {button(
                'Delete for me',
                () => run(() => update((x) => (x.messages = x.messages.filter((m) => m.id !== chosen.id)))),
                'trash-2'
              )}
              {chosen.mine && button('Delete for everyone', () => open('Delete for everyone'), 'trash-2')}
            </>
          )}
          {modal === 'Delete for everyone' &&
            button('Confirm deletion', () => run(() => send({ type: 'delete', ref: chosen.id })), 'trash-2')}
          {modal === 'Edit' &&
            form(
              (d) => send({ type: 'edit', ref: chosen.id, body: d.body }),
              <textarea required name="body" defaultValue={chosen.body} maxLength={3500} />,
              'Save'
            )}
          {modal === 'Forward' &&
            chats.map(([k]) => (
              <div key={k}>
                {button(title(s, k), () =>
                  run(() =>
                    a.send(k, {
                      type: 'message',
                      body: chosen.body,
                      file: chosen.file,
                      forumCitation: chosen.forumCitation,
                      ttl: at(s.chats, k)?.ttl,
                    })
                  )
                )}
              </div>
            ))}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
      {call && <CallScreen key={call.cid} c={call} engine={engine} s={s} />}
    </>
  );
}
function App() {
  const [s, set] = use(null),
    [call, show] = use(null),
    [notice, toast] = use('');
  const [a] = use(
    () =>
      new Account(
        set,
        (e, from, target, time) => {
          if (e.type === 'call') attempt(engine.signal(e, from, target, time));
          if (e.type === 'failed') warn('A message could not be verified.');
          if (
            (e.type === 'message' || e.op === 'invite') &&
            document.hidden &&
            a.s.notify &&
            !at(a.s.chats, target)?.muted &&
            window.Notification?.permission === 'granted'
          )
            new Notification('Received', { body: e.type === 'message' ? 'New encrypted message' : 'Incoming call' });
        },
        () => {
          engine.end(false);
          location.reload();
        }
      )
  );
  const [engine] = use(() => new Calls(a, show, warn));
  useEffect(() => {
    let timer;
    const receive = (e) => {
      toast(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => toast(''), 4800);
    };
    window.addEventListener('errorToast', receive);
    window.addEventListener('pagehide', () => engine.end(false));
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload();
    });
  }, []);
  return (
    <>
      {s ? <Messenger a={a} engine={engine} call={call} s={s} /> : <Login a={a} />}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
createRoot(document.querySelector('#root')).render(<App />);
