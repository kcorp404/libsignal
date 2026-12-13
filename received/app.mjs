// SPDX-License-Identifier: AGPL-3.0-only
import { fresh, credentials, hash, run, start } from './crypto.mjs';
const $ = (s) => document.querySelector(s),
  root = $('#root'),
  dialog = $('dialog');
const icon = (k) => ICONS[k] || '';
const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const source = 'https://github.com/kcorp404/libsignal/tree/codex/received/received';
const brand = '<div class="brand"><img src="/mark.svg" width="39" height="39" alt="">Received</div>';
const wasm = start('/pkg/received_bg.wasm');
let me = '',
  auth,
  state,
  version = 0,
  active = '',
  draftPeer,
  phrase = '',
  busy = false,
  unread = new Set(),
  timer;
function toast(s) {
  clearTimeout(timer);
  $('#toast').textContent = s;
  timer = setTimeout(() => ($('#toast').textContent = ''), 4400);
}
function popup(title, html) {
  dialog.innerHTML =
    '<header><h2>' +
    title +
    '</h2><button class="round" aria-label="Close" id="close">' +
    icon('x') +
    '</button></header>' +
    html;
  $('#close').onclick = () => dialog.close();
  dialog.showModal();
}
function help() {
  popup(
    'How Received works',
    `<article>
 <h3>Share your username</h3><p>Anyone who knows your exact username can start a chat. No email, phone number or address book is required.</p>
 <h3>Keep all 16 words private</h3><p>Your browser generates your key. It unlocks your account and message history. There is no reset. Anyone with your username and key can sign in as you.</p>
 <h3>One active tab</h3><p>Refreshing locks your inbox. Signing in elsewhere ends the earlier session. Sessions expire after 12 hours.</p>
 <h3>What the server sees</h3><p>The server stores public keys, usernames, an encrypted backup and queued ciphertext. It can see traffic metadata including IP addresses, who messages whom and when. Your browser encrypts messages using libsignal. Compare fingerprints with contacts on another channel.</p>
 <h3>Experimental service</h3><p>This independent build has not been audited. It supports 24 chats and keeps up to 100 recent messages per chat, trimming older history as space runs out. At 24 chats, messages from new contacts are dropped. Trial hosting ends March 12, 2027 or when the credits run out, whichever comes first. Data may be lost. Avoid sensitive conversations.</p>
 <a href="${source}" target="_blank" rel="noopener">Source code</a> · <a href="/credits.txt" target="_blank">Licenses</a></article>`
  );
}
async function api(op, data = {}, user = me, key = auth) {
  const response = await fetch('/api/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key.token } : {}) },
    body: JSON.stringify({ ...data, user }),
  });
  const result = await response.json().catch(() => ({ error: 'Service is unavailable. Please retry.' }));
  if (!response.ok) {
    if (response.status === 401 && auth && auth === key) lock();
    throw Error(result.error || 'Please retry.');
  }
  return result;
}
function lock() {
  if (dialog.open) dialog.close();
  state = auth = draftPeer = null;
  active = phrase = '';
  unread.clear();
  version = 0;
  welcome(true);
}
function handle(error) {
  const msg = error?.message || 'Unable to complete that action.';
  const el = dialog.open ? $('dialog .error') : $('.error');
  if (el) el.textContent = msg;
  else toast(msg);
}
function action(form, fn) {
  form.onsubmit = async (event) => {
    event.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    if (btn.disabled) return;
    const siblings = [...document.querySelectorAll('#back,#switch')];
    siblings.forEach((b) => (b.disabled = true));
    btn.disabled = true;
    form.querySelector('.error')?.replaceChildren();
    try {
      await fn();
    } catch (e) {
      handle(e);
    } finally {
      btn.disabled = false;
      siblings.forEach((b) => (b.disabled = false));
    }
  };
}
function waves() {
  let lines = '';
  for (let i = 0; i < 72; i++) {
    const t = i / 71;
    lines +=
      '<path d="M-30 ' +
      (195 - 110 * t) +
      ' C120 ' +
      (180 + 170 * t) +
      ' 200 ' +
      (10 + 440 * t) +
      ' 335 ' +
      (130 + 115 * t) +
      ' S535 ' +
      (240 - 300 * t) +
      ' 665 ' +
      (35 + 80 * t) +
      '" opacity="' +
      (0.32 + 0.55 * t) +
      '"/>';
  }
  return (
    '<svg class="waves" aria-hidden="true" viewBox="0 0 600 340" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="1.1">' +
    lines +
    '</svg>'
  );
}
const field = (id, value = '') =>
  `<label for="${id}">Username</label><div class="field"><span>@</span><input id="${id}" required value="${esc(value)}" autocomplete="off" autocapitalize="none" spellcheck="false" pattern="[A-Za-z][A-Za-z0-9_]{2,23}" maxlength="24" title="3 to 24 letters, numbers or underscores, starting with a letter" placeholder="yourname"></div>`;
const submit = (title) =>
  `<p class="error" role="alert"></p><button type="submit" class="primary">${title}${icon('arrow-right')}</button>`;
function welcome(login = false) {
  phrase = '';
  root.className = 'welcome';
  root.innerHTML = `<nav>${brand}<button id="help">${icon('circle-help')} How it works</button></nav>
 <section class="landing"><div class="poster"><div class="eyebrow">${icon('radio')} PRIVATE MESSENGER</div><h1>Signal<br><em>received.</em></h1><p>Encrypted conversations with just a username.</p>${waves()}</div>
 <div class="account"><div class="box">
 <h2>${login ? 'Welcome back' : 'Create your account'}</h2>
 <p>${login ? 'Enter your username and private key.' : 'No phone number or email needed.'}</p>
 <form>${field('user', me)}
 ${
   login
     ? `<label for="secret">16-word key</label><textarea id="secret" rows="4" required spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="Enter your words in order"></textarea>`
     : `<small>3–24 characters. Letters, numbers and underscores.</small>
 <div class="keytip">${icon('key-round')}<div><b>One key, 16 words</b><p>You’ll need it to sign in. If you lose it, you lose your account.</p></div></div>`
 }
 ${submit(login ? 'Sign in' : 'Generate my key')}</form>
 <div class="switch">${login ? 'New to Received?' : 'Already have a key?'} <button id="switch">${login ? 'Create an account' : 'Sign in'}</button></div>
 </div></div></section>
 <footer><span>${icon('lock-keyhole')} End-to-end encrypted</span><span>Experimental · <a href="${source}" target="_blank" rel="noopener">${icon('code-xml')} Source code</a></span></footer>`;
  $('#help').onclick = help;
  $('#switch').onclick = () => {
    me = $('#user').value;
    welcome(!login);
  };
  action($('form'), async () => {
    me = $('#user').value.toLowerCase();
    if (!login) {
      phrase = fresh();
      return backup();
    }
    const input = $('#secret').value;
    const c = await credentials(me, input);
    await wasm;
    const { challenge } = await api('challenge');
    const data = await api('login', { sig: c.proof(challenge), tokenHash: c.tokenHash });
    c.forget();
    state = await c.open(data.vault, data.version);
    version = data.version;
    auth = c;
    inbox();
  });
}
function backup() {
  $('.landing').classList.add('saving');
  $('.box').innerHTML = `<button id="back">${icon('arrow-left')} @${esc(me)}</button>
 <h2>Save your key</h2><p>Write these words down in order or use a password manager. There’s no reset.</p>
 <ol>${phrase
   .split(' ')
   .map((w) => '<li>' + w + '</li>')
   .join('')}</ol>
 <button id="copy">${icon('copy')} Copy all 16 words</button>
 <form><label class="confirm"><input type="checkbox" required>I’ve saved my key somewhere safe.</label>${submit('Create account')}</form>`;
  $('#back').onclick = () => welcome();
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(phrase);
      toast('Copied. Keep your clipboard private.');
    } catch {
      toast('Select the words and copy them manually.');
    }
  };
  action($('form'), async () => {
    await wasm;
    const c = await credentials(me, phrase),
      { keys, bundle } = run('generate');
    const first = { keys, bundle, chats: {} };
    const vault = await c.seal(first, 0);
    await api('register', { vault, pub: c.pub, bundle, tokenHash: c.tokenHash });
    c.forget();
    auth = c;
    state = first;
    version = 0;
    phrase = '';
    inbox();
  });
}
const avatar = (user) => '<span class="avatar">' + esc(user[0].toUpperCase()) + '</span>';
function inbox() {
  root.className = 'inbox';
  root.innerHTML = `<aside><header>${brand}<button id="new" class="round" aria-label="New chat" title="New chat">${icon('plus')}</button></header>
 <div id="list"></div><div class="profile">${avatar(me)}<div><b>@${esc(me)}</b><small id="status">Connecting…</small></div><button id="help" class="round" aria-label="How it works">${icon('circle-help')}</button><button id="logout" class="round" title="Sign out" aria-label="Sign out">${icon('log-out')}</button></div></aside><section id="thread"></section>`;
  $('#help').onclick = help;
  $('#new').onclick = newChat;
  $('#logout').onclick = async () => {
    try {
      await api('logout');
    } catch {
    } finally {
      location.reload();
    }
  };
  list();
  thread();
  sync();
}
function list() {
  const entries = Object.entries(state.chats).sort((a, b) => b[1].time - a[1].time);
  $('#list').innerHTML =
    entries
      .map(
        ([name, chat]) =>
          `<button data-user="${esc(name)}" class="contact ${active === name ? 'selected' : ''}">${avatar(name)}<span><b>@${esc(name)}</b><small>${esc(chat.messages.at(-1)?.body || 'No messages')}</small></span>${unread.has(name) ? '<i></i>' : ''}</button>`
      )
      .join('') || '<p>No conversations yet.</p><button class="start">Start a chat</button>';
  document.querySelectorAll('[data-user]').forEach((el) => (el.onclick = () => select(el.dataset.user)));
  if ($('#list .start')) $('#list .start').onclick = newChat;
}
function select(name, bundle) {
  active = name;
  draftPeer = bundle;
  unread.delete(name);
  list();
  thread();
}
function newChat() {
  popup('New chat', `<form>${field('peer')}${submit('Open chat')}</form>`);
  $('#peer').focus();
  action($('dialog form'), async () => {
    const peer = $('#peer').value.toLowerCase();
    const { bundle } = await api('lookup', { peer });
    checkIdentity(getChat(state, peer), bundle.id);
    dialog.close();
    select(peer, bundle);
  });
}
function getChat(s, key) {
  return Object.hasOwn(s.chats, key) ? s.chats[key] : undefined;
}
function checkIdentity(chat, id) {
  if (chat && chat.id !== id) throw Error('Contact key changed. Messaging blocked.');
}
function thread() {
  root.classList.toggle('reading', !!active);
  if (!active) {
    $('#thread').innerHTML =
      `<div class="empty"><img src="/mark.svg" width="80" alt=""><h2>Signal received.</h2><p>Share <b>@${esc(me)}</b> or start a chat with a username.</p><button class="primary start">${icon('message-circle-plus')} New chat</button></div>`;
    $('#thread .start').onclick = newChat;
    return;
  }
  $('#thread').innerHTML =
    `<header><button id="return" class="round" aria-label="Back">${icon('arrow-left')}</button>${avatar(active)}<b>@${esc(active)}</b><button id="verify" title="Compare fingerprints" aria-label="Compare fingerprints" class="round">${icon('shield-check')}</button><button id="remove" class="round" title="Remove chat" aria-label="Remove chat">${icon('trash-2')}</button></header>
 <div id="messages"></div><form id="composer"><input aria-label="Message" required autocomplete="off" maxlength="1200" placeholder="Write a message…" id="body"><button class="round" type="submit" aria-label="Send">${icon('send')}</button></form>`;
  $('#return').onclick = () => select('');
  $('#verify').onclick = verifyContact;
  $('#remove').onclick = () => {
    const peer = active;
    if (!getChat(state, peer)) return select('');
    popup(
      'Remove chat?',
      `<article><p>Erase your history and saved fingerprint for @${esc(peer)}. Their copy stays on their account. Messages already in transit may be lost. Compare fingerprints again if you reconnect.</p></article><form>${submit('Remove from my inbox')}</form>`
    );
    action($('dialog form'), async () => {
      if (busy) throw Error('Syncing. Try again in a moment.');
      busy = true;
      try {
        const next = structuredClone(state);
        delete next.chats[peer];
        await commit(next, 'save', { ack: [] });
        dialog.close();
        select('');
      } finally {
        busy = false;
      }
    });
  };
  renderMessages();
  action($('#composer'), send);
  $('#body').focus();
}
function renderMessages() {
  if (!active) return;
  const box = $('#messages'),
    chat = getChat(state, active),
    stick = box.scrollHeight - box.scrollTop - box.clientHeight < 70;
  box.innerHTML =
    '<small>' +
    icon('lock-keyhole') +
    ' End-to-end encrypted</small>' +
    (chat?.messages || [])
      .map(
        (m) =>
          `<div class="bubble ${m.mine ? 'mine' : ''}">${esc(m.body)}<time>${new Date(m.time).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time></div>`
      )
      .join('');
  if (stick) box.scrollTop = box.scrollHeight;
}
async function verifyContact() {
  const name = active,
    peer = getChat(state, name) || draftPeer;
  const pair = [me + ':' + state.bundle.id, name + ':' + peer.id].sort().join('|');
  const hex = Array.from(await hash(pair), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .match(/.{4}/g)
    .join(' ');
  popup(
    'Compare fingerprints',
    `<article><p>Check these groups with @${esc(name)} in person or on a separate trusted channel. If any differ, stop chatting.</p><code>${hex}</code><p>Both of you should see the same fingerprint.</p></article>`
  );
}
function append(s, peer, id, session, body, time, mine) {
  const chat = getChat(s, peer) ?? (s.chats[peer] = { id, messages: [] });
  chat.session = session;
  chat.time = time;
  chat.messages.push({ body, time, mine });
  chat.messages = chat.messages.slice(-100);
}
// Keep ratchets and the newest messages, trimming old history before the
// encrypted Firestore document reaches its upload limit.
function trim(next) {
  const size = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
  let n = size(next);
  if (n <= 438000) return;
  const ordered = Object.values(next.chats)
    .flatMap((c) => c.messages.map((m) => [c, m]))
    .sort((a, b) => a[1].time - b[1].time);
  for (const [c, m] of ordered) {
    if (n <= 438000) break;
    if (c.messages.length <= 1) continue;
    c.messages.splice(c.messages.indexOf(m), 1);
    n -= size(m) + 1;
  }
  if (n > 449900) throw Error('Encrypted storage is full. Remove an older chat.');
}
async function commit(next, op, fields) {
  trim(next);
  const saved = await api(op, { ...fields, vault: await auth.seal(next, version + 1), version });
  state = next;
  version = saved.version;
  list();
  renderMessages();
}
async function send() {
  if (busy) {
    toast('Syncing. Try again in a moment.');
    return;
  }
  const input = $('#body'),
    body = input.value.trim(),
    peer = active;
  if (!body) return;
  busy = true;
  try {
    const chat = getChat(state, peer);
    if (!chat && Object.keys(state.chats).length >= 24)
      throw Error('Remove a chat to open a new one. The limit is 24.');
    const bundle = chat ? { id: chat.id } : draftPeer;
    const { session, cipher, kind } = run({ me, peer, keys: state.keys, bundle, body, session: chat?.session });
    const next = structuredClone(state);
    append(next, peer, bundle.id, session, body, Date.now(), true);
    await commit(next, 'send', { peer, kind, cipher });
    if (input.value.trim() === body) input.value = '';
    if (peer === active) {
      $('#messages').scrollTop = $('#messages').scrollHeight;
      input.focus();
    }
  } finally {
    busy = false;
  }
}
async function sync() {
  if (!auth || busy || document.hidden) return;
  busy = true;
  try {
    const data = await api('poll', { version });
    if (data.vault) {
      state = await auth.open(data.vault, data.version);
      version = data.version;
      list();
      renderMessages();
    }
    if (data.queue.length) {
      const next = structuredClone(state);
      const received = [];
      let rejected = 0;
      for (const m of data.queue) {
        try {
          const peer = m.from,
            chat = getChat(next, peer);
          checkIdentity(chat, m.identity);
          const { session, body } = run({
            me,
            peer,
            keys: next.keys,
            bundle: { id: m.identity },
            session: chat?.session,
            kind: m.kind,
            cipher: m.cipher,
          });
          if (!chat && Object.keys(next.chats).length >= 24) {
            rejected++;
            continue;
          }
          append(next, peer, m.identity, session, body, m.time, false);
          received.push(peer);
        } catch {
          rejected++;
        }
      }
      await commit(next, 'save', { ack: data.queue.map((m) => m.id) });
      received.forEach((peer) => {
        if (peer !== active) unread.add(peer);
      });
      list();
      if (rejected) toast('Dropped ' + rejected + ' message(s) due to failed verification or the 24-chat limit.');
    }
    $('#status').textContent = 'Connected';
  } catch (e) {
    if ($('#status')) $('#status').textContent = 'Sync paused';
    if (!auth || e.message.includes('storage')) handle(e);
  } finally {
    busy = false;
  }
}
setInterval(sync, 5000);
document.addEventListener('visibilitychange', sync);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
welcome();
