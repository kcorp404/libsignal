// Test the shipped bundle against the real local backend and an isolated DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { credentials, run, start, fresh } from './crypto.mjs';
process.env.RECEIVED_DATA = ':memory:';
const server = (await import('./server.mjs')).default;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + server.address().port;
const nativeFetch = globalThis.fetch;
const payloads = [];
globalThis.fetch = (url, opts) => {
  if (opts?.body) payloads.push(opts.body);
  return nativeFetch(new URL(url, origin), opts);
};
const dom = new JSDOM(fs.readFileSync('./public/index.html', 'utf8'), { url: origin, pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const dialog = dom.window.HTMLDialogElement.prototype;
dialog.showModal ??= function () {
  this.open = true;
};
dialog.close ??= function () {
  this.open = false;
};
const $ = (s) => document.querySelector(s);
async function until(f) {
  for (let i = 0; i < 200; i++) {
    if (f()) return;
    await wait(20);
  }
  throw Error('Timed out: ' + f + ' ' + ($('.error')?.textContent || $('#toast').textContent));
}
let tick;
globalThis.setInterval = (cb) => {
  tick = cb;
  return { unref() {} };
};
test('signup, restore, chat, verify and receive through the built client', async (t) => {
  t.after(() => {
    server.close();
    dom.window.close();
  });
  await start(fs.readFileSync('./public/pkg/received_bg.wasm'));
  const other = 'constructor';
  const c = await credentials(other, fresh());
  const { keys, bundle } = run('generate');
  const post = async (op, b) => {
    let r = await fetch('/api/' + op, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.token },
      body: JSON.stringify({ user: other, ...b }),
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  await post('register', { pub: c.pub, tokenHash: c.tokenHash, bundle, vault: await c.seal({ keys }, 0) });
  await import('./public/app.js');
  $('#user').value = 'Alice';
  $('form').requestSubmit();
  await until(() => $('li'));
  const words = [...document.querySelectorAll('li')].map((e) => e.textContent).join(' ');
  assert.equal(words.split(' ').length, 16);
  $('input[type=checkbox]').checked = true;
  $('form').requestSubmit();
  await until(() => $('#status')?.textContent === 'Connected');
  $('#new').click();
  $('#peer').value = other;
  $('dialog form').requestSubmit();
  await until(() => $('#body'));
  $('#verify').click();
  await until(() => $('code'));
  assert.equal($('code').textContent.length, 79);
  $('#close').click();
  const body = 'hello <tag> 🌳';
  $('#body').value = body;
  $('#composer').requestSubmit();
  await until(() => $('.bubble'));
  assert(!$('.bubble tag'));
  const { queue } = await post('poll', { version: 0 });
  const input = { me: other, peer: 'alice', keys, bundle: { id: queue[0].identity } };
  const read = run({ ...input, kind: queue[0].kind, cipher: queue[0].cipher });
  assert.equal(read.body, body);
  const reply = run({ ...input, session: read.session, body: 'reply from another account' });
  await post('send', {
    peer: 'alice',
    version: 0,
    vault: await c.seal({ keys }, 1),
    kind: reply.kind,
    cipher: reply.cipher,
  });
  await tick();
  assert.equal(document.querySelectorAll('.bubble').length, 2);
  await import('./public/app.js?restore');
  $('#switch').click();
  $('#user').value = 'alice';
  $('#secret').value = words;
  $('form').requestSubmit();
  await until(() => $('.contact'));
  $('.contact').click();
  assert.equal(document.querySelectorAll('.bubble').length, 2);
  assert(!payloads.some((p) => p.includes(words) || p.includes(body) || p.includes('reply from another account')));
});
