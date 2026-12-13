import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const p = await browser.newPage();
  p.on('pageerror', (error) => console.error(error.message.slice(0, 100)));
  await p.goto('http://127.0.0.1:8791');
  await p.getByRole('button', { name: 'Generate QR code' }).click({ timeout: 8000 });
  const img = p.locator('img[alt*=QR]');
  await img.waitFor({ timeout: 20000 });
  console.log('Local Signal linking image rendered', await img.evaluate((i) => i.complete && i.naturalWidth > 150));
} finally {
  await browser.close();
}
