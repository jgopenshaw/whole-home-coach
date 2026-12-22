// Upgrade 13 (phone): no sample prices on a signed-in phone, job notes copied instead of a pretend sync,
// and coaching built from the real visit.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const BASE = process.env.FIELD_URL || 'http://localhost:8765/';
const fake = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
const ctx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  serviceWorkers: 'block',
  permissions: ['clipboard-read', 'clipboard-write'],
});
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
await page.fill('#nvJob', 'J-5150');
await page.click('[data-act=nvtype] >> text=Tune-up');
await page.click('[data-act=nvstart]');
await page.waitForSelector('#consentState');
await page.fill('#consentNames', 'Pat');
await page.click('[data-act=consent2][data-o=yes]');
await page.click('[data-act=start]');
await page.waitForTimeout(400);
const cok = page.locator('[data-act=consentok]');
if (await cok.count()) await cok.click();
// the company's process with its price book (not marked real yet); some failed checks
await page.evaluate(() => {
  P = seed();
  P.pricebook.names.recommended = 'Repair and protect plus';
  F.data.f_age = 14;
  F.data.f_systype = SYS[0];
  F.data.f_concern = 'Upstairs too hot';
  F.data.f_outcome = 'Follow-up scheduled';
  F.data.f_fu = 'Thu 5:30 PM';
  for (const s of P.steps)
    for (const f of s.fields)
      if (f.type === 'check')
        F.data[f.id] =
          f.label === 'Condensate drain'
            ? { r: 'fail', note: 'Slow drain, algae at trap' }
            : f.label === 'Outdoor coil'
              ? { r: 'fail', v: 0.78, note: 'Packed on two sides' }
              : { r: 'pass' };
  const push = (sp, text, ms) =>
    F.tx.push({ at: Scoring.fmtAt(ms), sp, text, o: { tp: Scoring.tagTopics(text) }, step: '', si: '', ms });
  push('H', 'The upstairs bedrooms are too hot all summer.', 60000);
  push('H', 'Upstairs is the main thing.', 90000);
  push('H', "That's a lot more than I was expecting, honestly.", 965000);
  const i = visibleSteps().findIndex(s => s.special === 'proposal');
  F.screen = 'step';
  F.idx = i;
  setView('visit');
});
await page.waitForTimeout(300);
const pr = await page.evaluate(() => {
  const p = proposal();
  return { priced: p.priced, totals: p.tiers.map(t => t.total), names: p.tiers.map(t => t.name) };
});
check(
  'signed in, price book not real: no prices',
  pr.priced === false && pr.totals.every(t => t == null) && pr.names[1] === 'Repair and protect plus',
  pr
);
const opt = await page.textContent('#phone');
check(
  'options screen says "Quote on site" and why',
  /Quote on site/.test(opt) && /Prices are not set yet/.test(opt) && !/\$\d/.test(opt.split('Options for')[1] || opt),
  opt.slice(0, 400)
);
await page.screenshot({ path: '/tmp/shots/u13-quote-on-site.png' });
await page.evaluate(() => {
  P.pricebook.set = true;
  renderField();
});
await page.waitForTimeout(200);
const pr2 = await page.evaluate(() => proposal().tiers.map(t => t.total));
check(
  'once marked real: prices show',
  pr2.every(t => typeof t === 'number' && t > 0) && /\$\d/.test(await page.textContent('#phone')),
  pr2
);
await page.evaluate(() => {
  P.pricebook.set = false;
});
// wrap-up: job notes, never a pretend sync
await page.evaluate(() => {
  F.screen = 'sync';
  F.chosen = 'recommended';
  setView('visit');
});
await page.waitForTimeout(300);
const wrap = await page.textContent('#phone');
check(
  'wrap-up shows job notes, never "Synced to ServiceTitan"',
  (await page.locator('#jobNotes').count()) === 1 && !/ServiceTitan|Sync now|Synced/.test(wrap),
  wrap.slice(0, 300)
);
const notes = await page.textContent('#jobNotesText');
check(
  'notes: equipment, concern and priorities, readings, recommendations, options and choice, outcome, follow-up',
  /Equipment: AC \+ gas furnace · 14 years old/.test(notes) &&
    /Concern: Upstairs too hot/.test(notes) &&
    /comfort/i.test(notes) &&
    /Outdoor coil: FAIL \(0\.78/.test(notes) &&
    /Clear and treat condensate drain/.test(notes) &&
    /Repair and protect plus: Quote on site \(chosen\)/.test(notes) &&
    /Outcome: Follow-up scheduled/.test(notes) &&
    /Follow-up: Thu 5:30 PM/.test(notes),
  notes
);
await page.evaluate(() => localStorage.setItem('fake_ok', '[]'));
await page.click('[data-act=finishcopy]');
await page.waitForTimeout(1500);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check('Finish visit and copy notes: notes on the clipboard', clip === notes, clip.slice(0, 80));
const syncRow = (await page.evaluate(() => JSON.parse(localStorage.getItem('fake_ok') || '[]')))
  .filter(x => x.table === 'integration_syncs')
  .flatMap(x => x.rows)[0];
check(
  'recorded as "copied", with the notes',
  syncRow && syncRow.status === 'copied' && syncRow.system === 'job_notes' && syncRow.request.notes === notes,
  syncRow
);
check(
  'the visit is saved as finished',
  (await page.evaluate(() => JSON.parse(localStorage.getItem('fake_ok') || '[]'))).some(
    x => x.table === 'interactions' && x.rows.some(r => r.status === 'completed')
  )
);
check(
  'screen confirms and offers to copy again',
  /Notes copied: paste them into the job/.test(await page.textContent('#phone')) &&
    (await page.locator('[data-act=copynotes]').count()) === 1
);
// coaching from the real visit
await page.evaluate(() => {
  V.rp = null;
  setView('coaching');
});
await page.waitForTimeout(400);
const ct = await page.textContent('#app');
check(
  'three tips from the weakest score lines',
  (await page.locator('#weakTips .ins-item').count()) === 3,
  (await page.textContent('#weakTips')).slice(0, 200)
);
check(
  "role-play starts with the customer's own objection, at its time",
  /Their own objection from the call \(16:05\)/.test(ct) &&
    /That's a lot more than I was expecting, honestly\./.test(ct) &&
    /said at 16:05/.test(ct),
  ct.slice(ct.indexOf('Role-play'), ct.indexOf('Role-play') + 400)
);
check(
  'the answers use their top priority',
  /comfort/.test(await page.locator('[data-act=rppick]').first().textContent())
);
for (let i = 0; i < 5; i++) {
  await page.click('[data-act=rppick] >> nth=0');
  await page.waitForTimeout(120);
}
const rt = await page.textContent('#app');
check(
  'covers price, think about it, spouse, other quotes and timing (5 rounds)',
  /We need to think about it/.test(rt) &&
    /talk it over with my spouse/.test(rt) &&
    /other quotes/.test(rt) &&
    /not the right time/.test(rt) &&
    /Role-play score/.test(rt)
);
check(
  'the timing round uses the price book option and plan names',
  /Repair and protect plus with Comfort Club/.test(rt)
);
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
  const d = await p.evaluate(() => {
    F.data.f_age = 14;
    for (const s of P.steps)
      for (const f of s.fields)
        if (f.type === 'check') F.data[f.id] = f.label === 'Condensate drain' ? { r: 'fail' } : { r: 'pass' };
    const pr = proposal();
    V.rp = null;
    return { priced: pr.priced, totals: pr.tiers.map(t => t.total), rp: curRP() === RP };
  });
  check('demo: sample prices and the scripted role-play', d.priced && d.totals.every(t => t > 0) && d.rp, d);
  check('demo: no errors', !e.length, e);
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
