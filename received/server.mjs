// SPDX-License-Identifier: AGPL-3.0-only
import { forums } from './forums.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHmac, randomBytes, createHash, verify, createPublicKey } from 'node:crypto';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const random = () => randomBytes(32).toString('base64');
const digest = (t) => createHash('sha256').update(t).digest('base64');
function check(ok, status = 400, msg = 'Invalid request') {
  if (!ok) throw Object.assign(Error(msg), { status });
}
function binary(x, min, max = min) {
  return (
    typeof x === 'string' && x.length >= min && x.length <= max && Buffer.from(x, 'base64').toString('base64') === x
  );
}
function name(x) {
  return typeof x === 'string' && /^[a-z][a-z0-9_]{2,23}$/.test(x);
}
function bundle(b) {
  check(
    b &&
      Number.isInteger(b.reg) &&
      b.reg > 0 &&
      b.reg < 16384 &&
      binary(b.id, 44) &&
      binary(b.key, 44) &&
      binary(b.sig, 88) &&
      binary(b.pq, 2092) &&
      binary(b.pqsig, 88)
  );
  return { reg: b.reg, id: b.id, key: b.key, sig: b.sig, pq: b.pq, pqsig: b.pqsig };
}
function backup(x) {
  check(binary(x, 128, 600000), 413, 'Encrypted storage limit reached. Clear older history and retry.');
  return x;
}

async function storage() {
  if (process.env.K_SERVICE || process.env.RECEIVED_FIRESTORE) {
    const { Firestore } = await import('@google-cloud/firestore');
    const users = new Firestore().collection('users');
    return (ids, fn) =>
      users.firestore.runTransaction(async (tx) => {
        const refs = ids.map((k) => (k.startsWith('!') ? users.firestore.collection('forums').doc(k) : users.doc(k)));
        const records = await tx.getAll(...refs);
        const [response, ...updates] = fn(...records.map((r) => r.data()));
        updates.forEach((x, i) => {
          if (x) tx.set(refs[i], x);
        });
        return response;
      });
  }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(process.env.RECEIVED_DATA || 'received.sqlite');
  db.exec('CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY,data TEXT NOT NULL)');
  const get = db.prepare('SELECT data FROM users WHERE name=?'),
    put = db.prepare('INSERT OR REPLACE INTO users VALUES (?,?)');
  return (ids, fn) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const [response, ...updates] = fn(...ids.map((k) => JSON.parse(get.get(k)?.data || 'null')));
      updates.forEach((x, i) => {
        if (x) put.run(ids[i], JSON.stringify(x));
      });
      db.exec('COMMIT');
      return response;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
}
const transact = await storage();
const limits = new Map();
function throttle(id, n) {
  const minute = Math.floor(Date.now() / 60000);
  let e = limits.get(id);
  if (e?.minute !== minute) {
    e = { count: 0, minute };
    limits.set(id, e);
  }
  check(++e.count <= n, 429, 'Please wait a minute and try again.');
}
setInterval(() => limits.clear(), 120000).unref();
function checkSession(a, token) {
  check(a && a.expires > Date.now() && digest(token) === a.tokenHash, 401, 'This session ended. Sign in again.');
}
function ice() {
  const host = process.env.TURN_HOST,
    key = process.env.TURN_KEY?.trim();
  if (!host || !key) return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  const username = Math.floor(Date.now() / 1000 + 3600) + ':' + randomBytes(10).toString('hex');
  return {
    iceServers: [
      { urls: 'stun:' + host + ':3478' },
      {
        urls: ['turn:' + host + ':3478?transport=udp', 'turn:' + host + ':3478?transport=tcp'],
        username,
        credential: createHmac('sha1', key).update(username).digest('base64'),
      },
    ],
  };
}
const bucket = process.env.MEDIA_BUCKET
  ? new (await import('@google-cloud/storage')).Storage().bucket(process.env.MEDIA_BUCKET)
  : null;
const media = new Map();
async function attachment(op, b, token) {
  await transact([b.user], (a) => {
    checkSession(a, token);
    return [{}];
  });
  if (op === 'upload') {
    throttle('uploads:' + b.user, 8);
    check(binary(b.data, 40, 11200000), 413, 'Choose a file under 8 MB.');
    const id = randomBytes(24).toString('hex');
    const raw = Buffer.from(b.data, 'base64');
    if (bucket)
      await bucket.file(id).save(raw, {
        resumable: false,
        contentType: 'application/octet-stream',
        preconditionOpts: { ifGenerationMatch: 0 },
      });
    else if (!process.env.K_SERVICE) {
      if (media.size >= 32) media.delete(media.keys().next().value);
      media.set(id, raw);
    } else check(false, 503, 'File storage unavailable.');
    return { id };
  }
  check(typeof b.id === 'string' && /^[0-9a-f]{48}$/.test(b.id));
  try {
    const data = bucket ? (await bucket.file(b.id).download())[0] : media.get(b.id);
    if (data) return { data: data.toString('base64') };
  } catch (e) {
    if (e.code !== 404) throw e;
  }
  check(false, 404, 'Attachment expired or unavailable.');
}
async function api(op, b, token, ip) {
  check(b && name(b.user), 400, 'Use 3–24 letters, numbers or underscores. Start with a letter.');
  const u = b.user;
  // Shared IPs are common on calls. Separate the account and network limits.
  throttle(ip, 720);
  if (token && binary(token, 44)) throttle('session:' + digest(token), 180);
  if (op === 'register' || op === 'login') throttle(ip + op, 10);
  if (op === 'register') {
    check(binary(b.pub, 44) && binary(b.tokenHash, 44));
    const user = {
      pub: b.pub,
      tokenHash: b.tokenHash,
      expires: Date.now() + 43200000,
      challenge: random(),
      version: 0,
      bundle: bundle(b.bundle),
      vault: backup(b.vault),
      queue: [],
    };
    return transact([u], (a) => {
      check(!a, 409, 'That username is taken. Choose another.');
      return [{ version: 0 }, user];
    });
  }
  if (op === 'challenge') return transact([u], (a) => [{ challenge: a?.challenge || random() }]);
  if (op === 'login')
    return transact([u], (a) => {
      check(binary(b.sig, 88) && binary(b.tokenHash, 44));
      const ok =
        a &&
        verify(
          null,
          Buffer.from(['Received-v1', u, a.challenge, b.tokenHash].join('|')),
          createPublicKey({
            key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(a.pub, 'base64').toString('base64url') },
            format: 'jwk',
          }),
          Buffer.from(b.sig, 'base64')
        );
      check(ok, 401, 'Check your username and all 16 words.');
      return [
        { version: a.version, vault: a.vault },
        { ...a, challenge: random(), tokenHash: b.tokenHash, expires: Date.now() + 43200000 },
      ];
    });
  check(binary(token, 44), 401, 'Sign in again.');
  if (op === 'forums') {
    throttle('forums:' + u, 75);
    return forums(transact, check, checkSession, name, b, token);
  }
  if (op === 'upload' || op === 'download') return attachment(op, b, token);
  if (op === 'batch') {
    const items = b.items;
    check(
      Array.isArray(items) &&
        items.length >= 1 &&
        items.length <= 7 &&
        items.every(
          (x) => x && name(x.peer) && x.peer !== u && [2, 3].includes(x.kind) && binary(x.cipher, 32, 48000)
        ) &&
        new Set(items.map((x) => x.peer)).size === items.length
    );
    return transact([u, ...items.map((x) => x.peer)], (a, ...peers) => {
      checkSession(a, token);
      check(a.version === b.version, 409, 'Sync your inbox and try again.');
      const next = { ...a, version: a.version + 1, vault: backup(b.vault) };
      const updates = peers.map((p, i) => {
        check(p, 404, 'Account unavailable.');
        const { kind, cipher } = items[i],
          queue = [...p.queue, { id: random(), from: u, identity: a.bundle.id, kind, cipher, time: Date.now() }];
        check(queue.length <= 64 && JSON.stringify(queue).length < 290000, 409, 'A recipient�s inbox is full.');
        return { ...p, queue };
      });
      return [{ version: next.version }, next, ...updates];
    });
  }
  const peer = op === 'lookup' || op === 'send';
  if (peer) check(name(b.peer) && u !== b.peer, 400, 'Enter another valid username.');
  return transact(peer ? [u, b.peer] : [u], (a, p) => {
    check(a && a.expires > Date.now() && digest(token) === a.tokenHash, 401, 'This session ended. Sign in again.');
    if (op === 'ice') return [ice()];
    if (op === 'logout') return [{ ok: true }, { ...a, tokenHash: '', expires: 0 }];
    if (peer) check(p, 404, 'No account with that username.');
    if (op === 'lookup') return [{ bundle: p.bundle }];
    if (op === 'poll')
      return [{ queue: a.queue, version: a.version, ...(b.version === a.version ? {} : { vault: a.vault }) }];
    check(op === 'save' || op === 'send', 404);
    check(b.version === a.version, 409, 'Your inbox changed. Sync and try again.');
    const next = { ...a, version: a.version + 1, vault: backup(b.vault) };
    const result = { version: next.version };
    if (op === 'save') {
      check(Array.isArray(b.ack) && b.ack.every((id, i) => a.queue[i]?.id === id), 409);
      next.queue = a.queue.slice(b.ack.length);
      return [result, next];
    }
    check([2, 3].includes(b.kind) && binary(b.cipher, 32, 12000));
    const mail = { id: random(), from: u, identity: a.bundle.id, kind: b.kind, cipher: b.cipher, time: Date.now() };
    const queue = [...p.queue, mail];
    check(
      queue.length <= 64 && JSON.stringify(queue).length < 290000,
      409,
      'Their inbox is full. Try after they sign in.'
    );
    return [result, next, { ...p, queue }];
  });
}
const types = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};
const allowed = new Set([
  '/index.html',
  '/style.css',
  '/app.js',
  '/mark.svg',
  '/font.woff2',
  '/credits.txt',
  '/pkg/received_bg.wasm',
]);
const server = createServer(async (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=()');
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'GET') {
      const file = path === '/' ? '/index.html' : path;
      check(allowed.has(file), 404);
      const data = await readFile(new URL('./public' + file, import.meta.url));
      res.setHeader('Content-Type', types[extname(file)]);
      return res.end(data);
    }
    check(req.method === 'POST' && path.startsWith('/api/') && req.headers['content-type'] === 'application/json', 400);
    check(!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin', 403);
    let raw = '',
      b;
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += chunk;
      check(raw.length < (path === '/api/upload' ? 11201000 : 970000), 413);
    }
    try {
      b = JSON.parse(raw);
    } catch {
      check(false);
    }
    const ip = process.env.K_SERVICE
      ? req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()
      : req.socket.remoteAddress;
    const result = await api(path.slice(5), b, req.headers.authorization?.replace(/^Bearer /, ''), ip);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result));
  } catch (e) {
    if (!e.status) console.error('Internal error', e.code || e.name);
    res.writeHead(e.status || 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e.status ? e.message : 'Service unavailable. Please retry.' }));
  }
});
export default server;
if (process.argv[1] === fileURLToPath(import.meta.url))
  server.listen(Number(process.env.PORT || 8787), process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1');
