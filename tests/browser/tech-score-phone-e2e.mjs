// Upgrade 12 (phone): a real technician visit is scored with the shared 100-point rules, never the example card.
//  - the coaching page on a signed-in visit shows the computed score and its six lines, no sample numbers
//  - finishing the visit saves the phone's technician score and asks the server to score it again ("rescore")
//  - customer priorities on the phone count only the customer's lines
//  - demo mode still shows its example card before the visit is run
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const BASE = process.env.FIELD_URL || 'http://localhost:8765/';
const fake = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
const ctx = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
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
await page.route('https://fake.supabase.co/**', r =>
  r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
);
await page.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
await page.goto(BASE);
await page.waitForSelector('#siEmail');
await page.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory');
await page.fill('#siEmail', 'tech.a@x.com');
for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
  await page.click('[data-act=sisend]');
  await page.waitForTimeout(800);
}
await page.fill('#siCode', '123456');
await page.click('[data-act=siverify]');
await page.waitForSelector('[data-act=nvopen]');
await page.click('[data-act=nvopen]');
await page.fill('#nvJob', 'J-4401');
await page.click('[data-act=nvtype] >> text=Tune-up');
await page.click('[data-act=nvstart]');
await page.waitForSelector('#consentState');
await page.fill('#consentNames', 'Pat');
await page.click('[data-act=consent2][data-o=yes]');
await page.click('[data-act=start]');
await page.waitForTimeout(400);
const cok = page.locator('[data-act=consentok]');
if (await cok.count()) await cok.click();
// a few lines as the live mic would hear them: the tech mentions "upstairs" a lot, the customer once
await page.evaluate(() => {
  const push = (sp, text, o = {}) =>
    F.tx.push({ at: clock(), sp, text, o, step: curStep().title, si: curStep().id, ms: Date.now() - F.t0 });
  push('T', 'Upstairs upstairs upstairs, let me check the upstairs return.', { tp: Scoring.tagTopics('upstairs') });
  push('H', 'The upstairs bedrooms are too hot.', { tp: Scoring.tagTopics('The upstairs bedrooms are too hot.') });
  push('H', 'And the bill was $412.', { tp: Scoring.tagTopics('And the bill was $412.') });
});
const pr = await page.evaluate(() => priorities().map(p => [p.key, p.mentions]));
check(
  'priorities count only the customer lines',
  JSON.stringify(pr) ===
    JSON.stringify([
      ['comfort', 1],
      ['bills', 1],
    ]),
  pr
);
const sc = await page.evaluate(() => {
  const s = scoreCard();
  return { live: s.live, real: !!s.sc, lines: s.sc && s.sc.lines.map(l => [l.id, l.max]), total: s.overall };
});
check(
  'signed-in visit: computed score, not the example',
  sc.live &&
    sc.real &&
    JSON.stringify(sc.lines) ===
      JSON.stringify([
        ['adherence', 25],
        ['discovery', 15],
        ['listening', 15],
        ['options', 20],
        ['objections', 10],
        ['closing', 15],
      ]),
  sc
);
await page.evaluate(() => setView('coaching'));
await page.waitForTimeout(400);
const coachText = await page.textContent('#app');
check(
  'coaching page: no sample numbers or example score',
  !/Pod average this month|Example score|Karen|Dylan's last 10/.test(coachText) &&
    /same rules the server uses/.test(coachText),
  coachText.slice(0, 300)
);
// finish: saves the phone's technician score and queues the server re-score
await page.evaluate(() => {
  localStorage.setItem('fake_ok', '[]');
  F.data.f_outcome = 'Tune-up only';
  VS.finish({ outcome: 'Tune-up only' });
});
await page.waitForTimeout(2500);
const sent = await page.evaluate(() => JSON.parse(localStorage.getItem('fake_ok') || '[]'));
const tv = sent
  .filter(x => x.table === 'scores')
  .flatMap(x => x.rows)
  .find(r => r.scorecard === 'tech_visit');
check(
  "finish saves the phone's technician score (scored by the phone)",
  tv && tv.scored_by === 'rule' && tv.max === 100 && tv.items.lines.length === 6,
  tv
);
check('the saved score carries no customer words', tv && !/bedrooms are too hot|\$412/.test(JSON.stringify(tv)));
const fn = (await page.evaluate(() => window.__sb.calls || [])).find(c => c[0] === 'fn' && c[1] === 'rescore');
check('finish asks the server to score the visit again', !!fn && !!fn[2].interaction_id, fn);
check('no page errors', !errors.length, errors);
await ctx.close();
{
  const c = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(BASE);
  await p.waitForTimeout(1500);
  const s = await p.evaluate(() => scoreCard().live);
  check('demo mode before the visit: example card, no errors', s === false && !e.length, { s, e });
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
