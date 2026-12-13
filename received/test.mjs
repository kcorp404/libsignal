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
  await call('logout', a);
  await call('logout', b);
  await call('poll', b, {}, 401);
});
