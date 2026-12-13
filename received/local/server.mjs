// Local-only unofficial Signal experiment. Never include the data directory in a deployment.
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import QR from 'qrcode';
const here = path.dirname(fileURLToPath(import.meta.url));
const base = path.resolve(process.env.SIGNAL_HOME || path.join(here, '../../../link'));
const java = path.join(
  base,
  fs.readdirSync(base).find((p) => /^jdk.*jre$/.test(p)),
  'bin/java.exe'
);
const port = Number(process.env.SIGNAL_LOCAL_PORT || 8791),
  host = '127.0.0.1:' + port;
const child = spawn(
  java,
  [
    '--enable-native-access=ALL-UNNAMED',
    '-cp',
    'signal-cli-0.14.11/lib/*',
    'org.asamk.signal.Main',
    '--config',
    './profile',
    '--scrub-log',
    'jsonRpc',
    '--ignore-attachments',
    '--ignore-stories',
    '--ignore-avatars',
    '--ignore-stickers',
  ],
  { cwd: base, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
);
const pending = new Map(),
  messages = [];
let account = '',
  qr = '',
  status = 'Starting',
  contacts = [],
  groups = [],
  linking = false;
function rpc(method, params = {}) {
  const id = randomUUID();
  return new Promise((ok, fail) => {
    const timer = setTimeout(
      () => {
        pending.delete(id);
        fail(Error('Timed out'));
      },
      method === 'finishLink' ? 150000 : 35000
    );
    pending.set(id, (msg) => {
      clearTimeout(timer);
      if (msg.error) fail(Error('Signal rejected ' + method));
      else ok(msg.result);
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, id, params }) + '\n');
  });
}
function add(to, mine, m) {
  if (!to || !m?.message || m.viewOnce) return;
  const time = m.timestamp || Date.now(),
    id = to + '|' + time;
  if (messages.some((x) => x.id === id)) return;
  messages.push({
    to,
    mine,
    body: m.message,
    time,
    id,
    expiry: m.expiresInSeconds ? time + m.expiresInSeconds * 1000 : 0,
  });
  if (messages.length > 300) messages.shift();
}
createInterface({ input: child.stdout }).on('line', (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
    return;
  }
  if (msg.method !== 'receive') return;
  const e = msg.params?.envelope || msg.params?.result?.envelope;
  if (!e) return;
  const out = e.syncMessage?.sentMessage,
    m = out || e.dataMessage;
  const dest = m?.groupInfo?.groupId
    ? 'group:' + m.groupInfo.groupId
    : out
      ? out.destinationNumber || out.destinationUuid
      : e.sourceNumber || e.sourceUuid;
  add(dest, !!out, m);
});
child.on('exit', () => {
  status = 'Bridge stopped. Restart the local service.';
  qr = '';
  account = '';
});
process.on('exit', () => child.kill());
async function refresh() {
  const accounts = await rpc('listAccounts');
  account = accounts[0]?.number || accounts[0]?.aci || '';
  if (!account) {
    status = 'Ready';
    return;
  }
  status = 'Linked';
  qr = '';
  const list = await rpc('listContacts', { account }).catch(() => []);
  contacts = list
    .map((x) => ({ id: x.number || x.uuid, name: x.name || x.profile?.givenName || x.number || x.uuid }))
    .filter((x) => x.id);
  const g = await rpc('listGroups', { account }).catch(() => []);
  groups = g.filter((x) => x.isMember !== false).map((x) => ({ id: 'group:' + x.id, name: x.name || 'Group' }));
}
async function link() {
  if (linking || account) return;
  linking = true;
  status = 'Requesting QR';
  try {
    const { deviceLinkUri } = await rpc('startLink');
    if (!deviceLinkUri.startsWith('sgnl://linkdevice?')) throw Error('Unsupported response');
    qr = await QR.toDataURL(deviceLinkUri, { width: 280, margin: 3, errorCorrectionLevel: 'M' });
    status = 'Scan with your phone';
    await rpc('finishLink', { deviceLinkUri, deviceName: 'Received Local' });
    qr = '';
    await refresh();
  } catch {
    qr = '';
    status = 'Link expired or declined. Try again.';
  } finally {
    linking = false;
  }
}
const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['local.js', 'text/javascript'],
  '/mark.svg': ['mark.svg', 'image/svg+xml'],
  '/style.css': ['style.css', 'text/css'],
  '/font.woff2': ['font.woff2', 'font/woff2'],
};
http
  .createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    try {
      if (req.headers.host !== host) throw Error();
      if (req.method === 'GET' && Object.hasOwn(assets, req.url)) {
        const [name, type] = assets[req.url];
        res.setHeader('Content-Type', type + '; charset=utf-8');
        return res.end(fs.readFileSync(path.join(here, 'static', name)));
      }
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/json' ||
        req.headers['x-local'] !== '1'
      )
        throw Error();
      let raw = '';
      for await (const part of req) {
        raw += part;
        if (raw.length > 24000) throw Error();
      }
      const { to, body } = JSON.parse(raw);
      if (req.url === '/link') link();
      else if (req.url === '/refresh' && account) await refresh();
      else if (req.url === '/send' && account) {
        if (
          typeof body !== 'string' ||
          !body.trim() ||
          body.length > 3500 ||
          typeof to !== 'string' ||
          (!/^\+[1-9]\d{5,14}$/.test(to) &&
            ![...contacts, ...groups].some((x) => x.id === to) &&
            !messages.some((m) => m.to === to) &&
            to !== account)
        )
          throw Error();
        const result = await rpc('send', {
          account,
          message: body,
          ...(to.startsWith('group:') ? { groupId: to.slice(6) } : { recipient: [to] }),
        });
        if (result.results?.some((r) => r.type !== 'SUCCESS')) throw Error();
        add(to, true, { message: body, timestamp: result.timestamp });
      } else if (req.url !== '/state') throw Error();
      for (let i = messages.length - 1; i >= 0; i--)
        if (messages[i].expiry && messages[i].expiry < Date.now()) messages.splice(i, 1);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ account, status, qr, linking, contacts, groups, messages }));
    } catch {
      res.writeHead(400);
      res.end('{}');
    }
  })
  .listen(port, '127.0.0.1', () =>
    refresh().catch(() => {
      status = 'Could not open the local Signal profile.';
    })
  );
