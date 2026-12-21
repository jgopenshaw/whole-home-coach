import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const base = process.argv[2] || 'http://localhost:8766/';
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
await page.route('**/js/config.js', async r => {
  const res = await r.fetch();
  let b = await res.text();
  b = b
    .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
    .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
  r.fulfill({ contentType: 'application/javascript', body: b });
});
await page.route(/emqx|hivemq/, r => r.abort());
await page.goto(base);
await page.waitForSelector('#csiEmail');
await page.screenshot({ path: '/tmp/shots/c1-signin.png' });
await page.fill('#csiEmail', 'lead.a@x.com');
await page.click('[data-act=csisend]');
await page.waitForSelector('#csiCode');
await page.fill('#csiCode', '123456');
await page.click('[data-act=csiverify]');
await page.waitForTimeout(800);
await page.click('#tab-visits');
await page.waitForSelector('[data-act=recopen]');
await page.screenshot({ path: '/tmp/shots/c2-visits.png' });
await page.click('[data-act=recopen] >> nth=0');
await page.waitForSelector('text=Recording consent');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/shots/c3-visit.png', fullPage: true });
const bgHidden = !(await page.locator('text=Channel Five').count());
await page.click('[data-act=recbg]');
const bgShown = (await page.locator('text=Channel Five').count()) > 0;
const relBtn = await page.locator('[data-act=recrel]').count();
await page.screenshot({ path: '/tmp/shots/c3b-background.png', fullPage: true });
await page.click('[data-act=recbg]');
await page.fill('#recNote', 'Great discovery');
await page.click('[data-act=recnote]');
await page.fill('#recScore', '88');
await page.click('[data-act=recscore]');
await page.click('#tab-team');
await page.waitForSelector('#tmName');
await page.fill('#tmName', 'Jamie Rep');
await page.fill('#tmEmail', 'jamie@x.com');
await page.click('[data-act=teamadd]');
await page.waitForTimeout(500);
await page.screenshot({ path: '/tmp/shots/c4-team.png', fullPage: true });
await page.click('#tab-monitor');
await page.waitForTimeout(1500);
await page.screenshot({ path: '/tmp/shots/c5-monitor.png' });
await page.click('#tab-settings');
await page.waitForTimeout(500);
const sb = await page.evaluate(() => window.__sb);
console.log(
  JSON.stringify(
    {
      writes: sb.writes.map(w => w.table + ':' + w.op),
      pod: await page.evaluate(() => Relay.code()),
      bgHidden,
      bgShown,
      relBtn,
      errors,
    },
    null,
    1
  )
);
await browser.close();
