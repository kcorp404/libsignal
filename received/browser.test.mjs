// Browser integration test. Uses only generated accounts and artificial camera/microphone streams.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
process.env.RECEIVED_DATA = ':memory:';
const server = (await import('./server.mjs')).default;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = process.env.RECEIVED_TEST_URL || 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});
const id = () => 'check_' + randomBytes(6).toString('hex');
const ids = [id(), id(), id()];
const errors = [];
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click();
async function make(i) {
  const p = await browser.newPage({ viewport: { width: 1200, height: 780 } });
  p.setDefaultTimeout(19000);
  if (process.env.RTC_DIAG)
    await p.addInitScript(() => {
      const Native = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends Native {
        constructor(config) {
          super(config);
          this.addEventListener('icecandidateerror', (e) => console.log('ICE error', e.errorCode));
          this.addEventListener('iceconnectionstatechange', () => console.log('ICE state', this.iceConnectionState));
          this.addEventListener('icegatheringstatechange', () => {
            if (this.iceGatheringState === 'complete')
              console.log('ICE candidates', (this.localDescription?.sdp.match(/a=candidate:/g) || []).length);
          });
        }
      };
    });
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error('Page error', e.message.slice(0, 200));
  });
  p.on('console', (e) => {
    if (e.text().startsWith('ICE ')) console.log(i, e.text());
    if (e.type() === 'error') console.error(e.text().slice(0, 180));
  });
  await p.goto(url);
  await p.waitForSelector('#user');
  if (i === 0 && process.env.SHOTS) await p.screenshot({ path: '../../entry.png' });
  await p.fill('#user', ids[i]);
  await click(p, 'Continue');
  await p.waitForSelector('li');
  const words = (await p.locator('li').allTextContents()).join(' ');
  assert.equal(words.split(' ').length, 16);
  await p.check('input[type=checkbox]');
  await click(p, 'Create account');
  await p.waitForSelector('#new');
  console.log('Registered', ids[i]);
  return { p, words };
}
async function send(p, text) {
  await p.fill('#body', text);
  await p.press('#body', 'Enter');
  await p.getByText(text, { exact: true }).first().waitFor();
}
async function media(p) {
  await p.waitForFunction(
    () =>
      [...document.querySelectorAll('.remoteCam video')].some(
        (v) => v.videoWidth > 0 && v.currentTime > 0 && v.srcObject?.getAudioTracks().some((t) => !t.muted)
      ),
    null,
    { timeout: 34000 }
  );
}
try {
  const { p: a, words } = await make(0),
    { p: b } = await make(1);
  if (process.env.TURN_HOST || process.env.RECEIVED_TEST_URL) {
    for (const p of [a, b]) {
      await p.getByRole('tab', { name: 'Settings' }).click();
      await p.getByLabel('Always relay calls').click();
      await p.locator('.detail input:checked').nth(1).waitFor();
      await p.getByRole('tab', { name: 'Chats' }).click();
    }
  }
  await click(a, 'New chat');
  await a.fill('#peer', ids[1]);
  await click(a, 'Open chat');
  await a.locator('dialog').waitFor({ state: 'detached' });
  await send(a, 'Are you free for a call?');
  await b.locator('[data-id="' + ids[0] + '"]').click();
  await b.locator('.timeline').getByText('Are you free for a call?').first().waitFor();
  await send(b, 'Yes, give me a minute.');
  await a.locator('.timeline').getByText('Yes, give me a minute.').first().waitFor();
  console.log('Two-way messages OK');
  assert.equal(await a.locator('.timeline').count(), 1);
  if (process.env.SHOTS) await a.screenshot({ path: '../../messages.png' });
  await b.getByRole('tab', { name: 'Forums' }).click();
  await b.locator('.fr-post').first().waitFor();
  await click(a, 'Video call');
  await click(b, 'Answer with video');
  await Promise.all([media(a), media(b)]);
  console.log(
    'Both participants received video and audio',
    process.env.TURN_HOST || process.env.RECEIVED_TEST_URL ? 'relay only' : 'direct'
  );
  await click(a, 'Mute');
  await click(a, 'Unmute');
  await click(b, 'Turn camera off');
  await click(b, 'Turn camera on');
  await a.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      canvas.getContext('2d').fillRect(20, 20, 150, 80);
      return canvas.captureStream(5);
    };
  });
  await click(a, 'Share screen');
  await a.getByText('Your screen').waitFor();
  await click(a, 'Stop sharing');
  await a.getByText('Your screen').waitFor({ state: 'detached' });
  console.log('Screen track replacement OK');
  await click(a, 'Hang up');
  await b.locator('.call').waitFor({ state: 'detached' });
  await b.getByRole('tab', { name: 'Chats' }).click();
  await b.locator('[data-id="' + ids[0] + '"]').click();
  await click(b, 'Voice call');
  await click(a, 'Answer');
  await a.waitForFunction(
    () =>
      document
        .querySelector('.remoteCam video')
        ?.srcObject?.getAudioTracks()
        .some((t) => !t.muted),
    null,
    { timeout: 35000 }
  );
  console.log('Voice call OK');
  await click(a, 'Hang up');
  await b.locator('.call').waitFor({ state: 'detached' });
  await a
    .locator('input[type=file]')
    .setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('encrypted test') });
  await click(b, 'note.txt');
  await b.locator('a[download]').waitFor();
  console.log('Encrypted attachment opened');
  await a.reload();
  await click(a, 'Sign in');
  await a.fill('#user', ids[0]);
  await a.fill('#secret', words);
  await a.locator('button[form=entry]').click();
  await a.locator('[data-id="' + ids[1] + '"]').click();
  await a.locator('.timeline').getByText('Yes, give me a minute.').first().waitFor();
  console.log('Restore OK');
  const { p: c } = await make(2);
  if (process.env.TURN_HOST || process.env.RECEIVED_TEST_URL) {
    await c.getByRole('tab', { name: 'Settings' }).click();
    await c.getByLabel('Always relay calls').click();
    await c.locator('.detail input:checked').nth(1).waitFor();
    await c.getByRole('tab', { name: 'Chats' }).click();
  }
  await click(a, 'New chat');
  await click(a, 'New group');
  await a.fill('[name=group]', 'Weekend plans');
  await a.fill('[name=names]', ids.slice(1).join(','));
  await click(a, 'Create group');
  await a.locator('dialog').waitFor({ state: 'detached' });
  await a.locator('header').getByText('Weekend plans').waitFor();
  await send(a, 'Saturday morning?');
  for (const p of [b, c]) {
    await p.getByText('Weekend plans', { exact: true }).first().click();
    await p.locator('.timeline').getByText('Saturday morning?').first().waitFor();
  }
  console.log('Three-party group delivery OK');
  await click(a, 'Create poll');
  await a.fill('[name=body]', 'When?');
  await a.fill('[name=options]', 'Eight\nNine');
  await click(a, 'Send poll');
  await click(c, 'Nine · 0');
  await a.locator('.timeline').getByText('Nine · 1').first().waitFor();
  console.log('Poll OK');
  await click(a, 'Video call');
  await Promise.all([click(b, 'Answer with video'), click(c, 'Answer with video')]);
  for (const p of [a, b, c])
    await p.waitForFunction(
      () =>
        [...document.querySelectorAll('.remoteCam video')].filter((el) => el.currentTime > 0 && el.videoWidth > 0)
          .length === 2,
      null,
      { timeout: 40000 }
    );
  console.log('Three-way media OK');
  for (const p of [a, b, c]) await click(p, 'Hang up').catch(() => {});
  await a.getByRole('tab', { name: 'Stories' }).click();
  await click(a, 'Create a story');
  await a.fill('[name=body]', 'Test update');
  await a.fill('[name=names]', ids[1]);
  await click(a, 'Share for 24 hours');
  await b.getByRole('tab', { name: 'Stories' }).click();
  await b.getByText('Test update').waitFor();
  console.log('Story OK');
  await c.setViewportSize({ width: 390, height: 844 });
  await c.getByRole('button', { name: 'Back', exact: true }).click();
  await c.getByRole('tab', { name: 'Settings' }).click();
  await c.getByLabel('Dark theme').click();
  await c.locator('body.dark-theme').waitFor();
  if (process.env.SHOTS) await c.screenshot({ path: '../../mobile.png' });
  console.log('Mobile dark settings OK');
  assert.deepEqual(errors, []);
} finally {
  for (const context of browser.contexts())
    for (const p of context.pages()) {
      console.log(
        'Test state',
        await p
          .locator('dialog [role=alert],.toast, .call header, #status')
          .allTextContents()
          .catch(() => [])
      );
    }
  await browser.close();
  server.close();
}
