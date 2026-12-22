// Demo mode (no backend configured) must behave as before.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const out = {};
for (const [name, url, size] of [
  ['field', 'http://localhost:8765/', { width: 420, height: 860 }],
  ['console', 'http://localhost:8766/', { width: 1360, height: 900 }],
]) {
  const page = await (await browser.newContext({ viewport: size })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/emqx|hivemq|huggingface|jsdelivr/, r => r.abort());
  await page.goto(url);
  await page.waitForTimeout(1500);
  if (name === 'field') {
    await page.click('[data-act=openjob] >> nth=0');
    await page.waitForSelector('[data-act=start]');
    out.fieldConsentDefault = await page.evaluate(() => F.consent);
    await page.click('[data-act=start]');
    await page.waitForTimeout(4000);
    out.fieldDemoLines = await page.evaluate(() => F.tx.length);
  } else {
    await page.click('#tab-visits');
    await page.waitForTimeout(300);
    out.consoleVisitsText = (await page.textContent('#app')).slice(0, 90);
    await page.click('#tab-builder');
    await page.waitForTimeout(500);
  }
  out[name + 'Errors'] = errors;
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
