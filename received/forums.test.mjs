// SPDX-License-Identifier: AGPL-3.0-only
// Use only the isolated in-memory database for posts and simulated payments.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
process.env.RECEIVED_DATA = ':memory:';
if (process.env.K_SERVICE || process.env.RECEIVED_FIRESTORE) throw Error('Requires SQLite');
const server = (await import('./server.mjs')).default;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click();
const link = (p, name) => p.getByRole('link', { name, exact: true }).first().click();
const tab = (p, name) => p.getByRole('tab', { name, exact: true }).click();
const shot = async (p, file) => {
  if (process.env.SHOTS) await p.screenshot({ path: '../../' + file + '.png' });
};
const make = async (name) => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await p.goto(base);
  await p.fill('#user', name);
  await click(p, 'Continue');
  await p.waitForSelector('li');
  await p.check('input[type=checkbox]');
  await click(p, 'Create account');
  await p.waitForSelector('#new');
  await tab(p, 'Forums');
  await p.waitForSelector('.fr-post');
  return p;
};
try {
  const a = await make('sunflower'),
    b = await make('nightowl');
  await shot(a, 'forums');
  await link(a, 'Create your own community');
  await a.fill('[name=sub]', 'analog');
  await a.fill('[name=about]', 'Film, tape and things with buttons.');
  await click(a, 'create community');
  await a.waitForSelector('.fr-leave');
  await link(a, 'Submit a new text post');
  const topic = 'How many photos are still on your first roll of film?';
  await a.fill('[name=title]', topic);
  await a.fill(
    '[name=body]',
    'I found a half-used camera in the attic and I’m looking for a good place to develop it.'
  );
  await click(a, 'submit');
  await a.waitForSelector('.fr-comments');
  const url = a.url();
  await b.goto(url);
  await b.waitForSelector('.fr-comments');
  await click(b, 'upvote');
  await b.waitForSelector('.fr-up.fr-chosen');
  await b.fill('[aria-label=comment]', 'I have seven left!');
  await click(b, 'save comment');
  await b.waitForSelector('.fr-comment');
  await click(a, 'refresh');
  await click(a, 'reply');
  await a.fill('[aria-label="reply text"]', 'What camera?');
  await a.locator('.fr-comment .fr-mini .fr-btn').click();
  await a.waitForSelector('.fr-comment .fr-comment');
  await shot(a, 'thread');
  console.log('Communities, vote, thread and nested reply OK');
  await a.locator('.fr-identity a').last().click();
  await click(a, '3 creddits · $11.97');
  await click(a, 'Confirm simulated payment');
  await a.waitForSelector('[role=status]');
  await shot(a, 'checkout');
  await click(a, 'Use 1 creddit');
  await click(a, 'Confirm activation');
  await a.getByText('Gold activated!', { exact: false }).waitFor();
  await a.goto(url);
  await click(a, 'give gold');
  await a.fill('[name=note]', 'Nice one!');
  await click(a, 'Spend 1 creddit');
  await a.locator('.fr-comment .fr-award').first().waitFor();
  await b.locator('.fr-identity a').last().click();
  await b.getByText(/Gold through/).waitFor();
  await link(b, 'r/lounge');
  await b.getByText(/velvet rope/).waitFor();
  console.log('Simulated checkout, redemption, gifting, lounge OK');
  await click(a, 'send to chat');
  await a.fill('[name=person]', 'nightowl');
  await click(a, 'Send citation');
  await a.locator('.timeline .fc-card').waitFor();
  await tab(b, 'Chats');
  await b.locator('[data-id="sunflower"]').click();
  await b.locator('.timeline .fc-card').waitFor();
  await shot(b, 'card');
  await click(b, 'Cite thread');
  await b.fill('[aria-label="Search threads"]', 'analog');
  await b.locator('.fc-list button').first().click();
  await click(b, 'Send citation');
  await a.locator('.timeline .fc-card').nth(1).waitFor();
  await b.fill('#body', url);
  await b.press('#body', 'Enter');
  await a.locator('.timeline').getByText(url, { exact: true }).waitFor();
  assert.equal(await a.locator('.timeline .fc-card').count(), 2);
  await b.setViewportSize({ width: 390, height: 844 });
  await shot(b, 'cardmobile');
  await a.locator('.timeline .fc-card').first().click();
  await click(a, 'edit');
  await a.fill('[aria-label="edit text"]', 'Updated text');
  await a.locator('.fr-post .fr-mini .fr-btn').click();
  await a.locator('.fr-self').getByText('Updated text').waitFor();
  await b.locator('.fc-card').first().click();
  await b.locator('.fr-self').getByText('Updated text').waitFor();
  await shot(b, 'threadmobile');
  await click(b, '← back to chat');
  assert.match(await b.locator('.timeline .fc-card').first().innerText(), /attic/);
  await click(a, 'delete');
  await click(a, 'yes, delete');
  await a.waitForSelector('.fr-nothing');
  await b.locator('.fc-card').first().click();
  await b.getByText(/Thread unavailable/).waitFor();
  await click(b, '← back to chat');
  await b.locator('.timeline .fc-card').first().waitFor();
  console.log('Encrypted chat citations, picker, plain URLs, snapshot after edits, mobile and deleted posts OK');
  assert.deepEqual(errors, []);
} catch (e) {
  for (const [i, c] of browser.contexts().entries()) {
    const p = c.pages()[0];
    await shot(p, 'fail' + i);
    console.log(p.url(), (await p.locator('body').innerText()).slice(-520));
  }
  throw e;
} finally {
  await browser.close();
  server.close();
}
