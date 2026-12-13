import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fresh, credentials, run, start } from './crypto.mjs';
await start(fs.readFileSync('./public/pkg/received_bg.wasm'));
process.env.RECEIVED_DATA = ':memory:';
const server = (await import('./server.mjs')).default;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = process.env.RECEIVED_TEST_URL || 'http://127.0.0.1:' + server.address().port;
const call = async (op, a, fields = {}, expected = 200) => {
  const res = await fetch(base + '/api/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.auth.token },
    body: JSON.stringify({ user: a.user, ...fields }),
  });
  const result = await res.json();
  assert.equal(res.status, expected, op + ' ' + (result.error || ''));
  return result;
};
async function account() {
  const user = 'test_' + crypto.randomUUID().replaceAll('-', '').slice(0, 14);
  const phrase = fresh(),
    auth = await credentials(user, phrase);
  assert.equal(phrase.split(' ').length, 16);
  const { bundle, keys } = run('generate');
  const vault = await auth.seal({ keys }, 0);
  const data = { pub: auth.pub, bundle, vault, tokenHash: auth.tokenHash };
  const a = { user, auth, phrase, keys, bundle, data };
  await call('register', a, data);
  return a;
}
test('registration, token rotation, offline encrypted exchange and key-only recovery', async (t) => {
  t.after(() => server.close());
  const a = await account(),
    b = await account();
  if (process.env.RECEIVED_TEST_URL) console.log('Temporary test IDs', a.user, b.user);
  await call('register', a, a.data, 409);
  await call('poll', { user: a.user, auth: b.auth }, {}, 401);
  const { challenge } = await call('challenge', a);
  const wrong = await credentials(a.user, fresh());
  await call('login', a, { tokenHash: wrong.tokenHash, sig: wrong.proof(challenge) }, 401);
  const auth = await credentials(a.user, a.phrase);
  const proof = { tokenHash: auth.tokenHash, sig: auth.proof(challenge) };
  const login = await call('login', a, proof);
  await call('login', a, proof, 401);
  await call('poll', a, {}, 401);
  a.auth = auth;
  assert.deepEqual((await auth.open(login.vault, 0)).keys, a.keys);
  await assert.rejects(wrong.open(login.vault, 0));
  await assert.rejects(auth.open(login.vault, 1));
  let version = 0;
  for (const [from, to] of [
    [a, b],
    [b, a],
    [a, b],
  ]) {
    const { bundle } = await call('lookup', from, { peer: to.user });
    const body = 'Received 🚀 ' + version;
    const { session, cipher, kind } = run({
      me: from.user,
      peer: to.user,
      keys: from.keys,
      bundle,
      body,
      session: from.session,
    });
    from.session = session;
    const send = {
      version,
      peer: to.user,
      cipher,
      kind,
      vault: await from.auth.seal({ keys: from.keys, session }, version + 1),
    };
    await call('send', from, send);
    await call('send', from, send, 409);
    const { queue } = await call('poll', to, { version });
    assert.equal(queue.length, 1);
    assert(!JSON.stringify(queue).includes(body));
    const input = {
      me: to.user,
      peer: from.user,
      keys: to.keys,
      bundle: { id: queue[0].identity },
      cipher: queue[0].cipher,
      kind: queue[0].kind,
      session: to.session,
    };
    assert.throws(() => run({ ...input, cipher: cipher.slice(0, -10) + 'AAAAAAAAAA' }));
    const read = run(input);
    assert.equal(read.body, body);
    to.session = read.session;
    await call('save', to, {
      version,
      ack: [queue[0].id],
      vault: await to.auth.seal({ keys: to.keys, session: to.session }, version + 1),
    });
    version++;
    assert.deepEqual((await call('poll', to, { version })).queue, []);
  }
  if (!process.env.RECEIVED_TEST_URL) {
    const forum = (user, action, fields, status) => call('forums', user, { action, ...fields }, status);
    await forum({ user: a.user, auth: b.auth }, 'read', {}, 401);
    const sub = 'discussion';
    await forum(a, 'create', { sub, about: 'Community' });
    await forum(b, 'create', { sub: 'Discussion', about: 'Duplicate' }, 409);
    await forum(b, 'about', { sub, about: 'Mine' }, 403);
    await forum(b, 'post', { sub, title: 'Link', url: 'file:///tmp' }, 400);
    const { thread: post } = await forum(b, 'post', { sub, title: 'Title', body: 'Post' });
    const thread = post.id;
    await forum(a, 'edit', { thread, body: 'Spoof' }, 403);
    await forum(b, 'lock', { thread }, 403);
    await forum(a, 'lock', { thread });
    await forum(b, 'reply', { thread, who: b.user, body: 'Reply' }, 403);
    await forum(a, 'lock', { thread });
    const reply = await forum(b, 'reply', { thread, who: b.user, body: 'Reply' });
    const comment = reply.thread.comments[0].id;
    assert.equal((await forum(a, 'save', { thread, comment })).me.savedComments[comment], thread);
    await forum(b, 'report', { thread, comment });
    await forum(b, 'report', { thread, comment });
    assert.equal((await forum(a, 'read', { thread })).thread.commentFlags, 1);
    assert.equal((await forum(b, 'read', { thread })).thread.commentFlags, undefined);
    assert.equal((await forum(a, 'approve', { thread, comment })).thread.commentFlags, 0);
    await forum(a, 'read', { thread: 'hq-8' }, 403);
    await forum(a, 'buy', { nonce: crypto.randomUUID(), quantity: 200 }, 400);
    const order = { nonce: crypto.randomUUID(), quantity: 1 };
    await Promise.all([forum(a, 'buy', order), forum(a, 'buy', order)]);
    assert.equal((await forum(a, 'read')).me.creddits, 1);
    const gift = { thread, comment, who: b.user, nonce: crypto.randomUUID() };
    await forum(a, 'give', { ...gift, who: a.user }, 409);
    await forum(a, 'give', gift);
    await forum(a, 'give', gift);
    await forum(a, 'give', { ...gift, nonce: crypto.randomUUID() }, 409);
    const recipient = await forum(b, 'read', { thread: 'hq-8', who: a.user });
    assert.equal(recipient.profile.creddits, undefined);
    assert.equal(recipient.me.inbox.filter((n) => n.text.includes('Gold')).length, 1);
    assert.ok(!recipient.me.inbox[0].text.includes(a.user));
    assert.equal((await forum(a, 'read', { thread })).thread.comments[0].gold, 1);
    console.log('Forum permissions, saved comments, reports, idempotent payment and anonymous Gold OK');
  }
  await call('logout', a);
  await call('logout', b);
  await call('poll', b, {}, 401);
});
