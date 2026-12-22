// End-to-end check of the field app (browser build) against a fake backend that records every write.
// Chrome's synthetic test microphone supplies audio; microphone permission is granted to the test page.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://localhost:8765/';
mkdirSync('/tmp/shots', { recursive: true });
const fake = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-fake-device-for-media-stream'],
});
const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, permissions: ['microphone'] });
const page = await ctx.newPage();
const errors = [],
  uploads = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => {
  if (m.type() === 'error' && !/mqtt|wss|ERR_|Failed to load resource|net::/i.test(m.text()))
    errors.push('console: ' + m.text());
});
await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
await page.route('**/js/config.js', async r => {
  const res = await r.fetch();
  let b = await res.text();
  b = b
    .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
    .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
  r.fulfill({ contentType: 'application/javascript', body: b });
});
await page.route('https://fake.supabase.co/**', async r => {
  const u = new URL(r.request().url());
  uploads.push({
    action: u.searchParams.get('action'),
    seq: u.searchParams.get('seq'),
    bytes: (r.request().postDataBuffer() || []).length,
    token: !!r.request().headers()['x-upload-token'],
  });
  r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
});
await page.route(/huggingface|jsdelivr|emqx|hivemq/, r => r.abort());
await page.goto(base);
try {
  await page.waitForSelector('#siEmail', { timeout: 8000 });
} catch (e) {
  await page.screenshot({ path: '/tmp/shots/00-fail.png' });
  console.log(
    'ERRORS',
    errors,
    await page.evaluate(() =>
      JSON.stringify({
        on: window.Backend && Backend.on,
        cfg: window.CONFIG,
        sb: typeof window.supabase,
        st: window.Backend && Backend.status(),
        demo: localStorage.getItem('whcoach_demo_ok'),
      })
    )
  );
  process.exit(1);
}
const shot = n => page.screenshot({ path: `/tmp/shots/${n}.png` });
await shot('01-signin');
await page.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory'); // app finished starting
await page.fill('#siEmail', 'tech.a@x.com');
for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
  await page.click('[data-act=sisend]');
  await page.waitForTimeout(800);
}
await page.waitForSelector('#siCode');
await page.fill('#siCode', '000000');
await page.click('[data-act=siverify]');
await page.waitForSelector('text=wrong or has expired');
await page.fill('#siCode', '123456');
await page.click('[data-act=siverify]');
await page.waitForSelector('[data-act=nvopen]');
await shot('02-today');
await page.click('[data-act=nvopen]');
await page.fill('#nvJob', '48213');
await page.click('[data-act=nvtype] >> nth=0');
await page.selectOption('#nvState', 'AZ');
await page.click('[data-act=nvstart]');
await page.waitForSelector('#consentState');
const startDisabled = await page.locator('[data-act=start]').isDisabled();
await shot('03-consent');
await page.selectOption('#consentState', 'CA');
await page.fill('#consentNames', 'Karen, Tom');
await page.click('[data-act=consent2][data-o=yes]');
await page.evaluate(() => {
  SoundCheck.T.windowMs = 1500;
  SoundCheck.T.minFrames = 2;
}); // short sound check for the test
await page.click('[data-act=start]');
await page.waitForSelector('[data-act=consentok]', { timeout: 8000 });
await page.waitForTimeout(2500);
await shot('04-recording');
const sound = await page.evaluate(
  () =>
    F.sound && { status: F.sound.status, speech: F.sound.speech, floor: F.sound.floor, cue: F.tx.some(t => t.sound) }
);
await page.click('[data-act=consentok]');
await page.evaluate(() => {
  micLine('The upstairs is way too hot and our bills went up a lot', { tone: 'emphatic', sec: 2.4 });
  micLine('Honestly the upstairs bedrooms are the problem', { sec: 1.8 });
  coachPush({ from: 'me', text: 'Can I offer a discount?' });
  coachPush({ from: 'ai', text: 'Re-anchor on value first.', conf: 82 });
});
for (let i = 0; i < 30; i++) {
  const chk = page.locator('[data-act=chk][data-r=pass]');
  const n = await chk.count();
  for (let k = 0; k < Math.min(n, 3); k++) await chk.nth(k).click();
  const t = page.locator('[data-act=task]');
  if (await t.count()) await t.first().click();
  if ((await page.locator('[data-act=next]').count()) === 0) break;
  await page.click('[data-act=next]');
  await page.waitForTimeout(150);
}
await shot('05-end');
const sync = page.locator('[data-act=sync]');
if (await sync.count()) await sync.first().click();
await page.waitForTimeout(5000);
await shot('06-synced');
const sb = await page.evaluate(() => window.__sb);
const outbox = await page.evaluate(() => Backend.status().waiting);
await page.goto(base + '#settings');
await page.waitForSelector('text=Account');
await page.waitForTimeout(1500);
await shot('07-settings');
const soundCard = await page.locator('#soundCard').count();
await page.uncheck('#noiseFilter');
const filterOff = await page.evaluate(() => localStorage.getItem('whcoach_noise_filter'));
await page.check('#noiseFilter');
await page.locator('#soundCard').screenshot({ path: '/tmp/shots/08-sound-card.png' });
writeFileSync('/tmp/shots/writes.json', JSON.stringify(sb.writes, null, 1));
const byTable = {};
for (const w of sb.writes) byTable[w.table] = (byTable[w.table] || 0) + w.rows.length;
console.log(
  JSON.stringify(
    {
      startDisabledBeforeConsent: startDisabled,
      byTable,
      calls: sb.calls.map(c => c.slice(0, 2)),
      uploads,
      outboxLeft: outbox,
      sound,
      soundCard,
      filterOff,
      errors,
    },
    null,
    1
  )
);
await browser.close();
