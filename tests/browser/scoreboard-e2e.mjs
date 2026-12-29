// Upgrade 18: the Scoreboard tab, week by week (Monday start).
//  - close rate on opportunity calls, average ticket, checklist completion, calls coached; pilot to date and weekly rows
//  - no assumed baseline: every tile says "Baseline: not entered yet" until a manager enters one
//  - a manager or admin enters the baseline (blanks stay blank); a pod leader cannot and sees only their pod; a tech sees a plain note
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const base = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
async function open(role, withBaseline) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(role + ': ' + e));
  await page.addInitScript(
    ([role, wb]) => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      localStorage.setItem('fake_role', role);
      const wk = (n, o) =>
        Object.assign(
          {
            week_of: new Date(Date.now() - n * 7 * 864e5).toISOString().slice(0, 10),
            current: n === 0,
            visits: 0,
            opportunity_calls: 0,
            sold: 0,
            close_rate: null,
            avg_ticket: null,
            tickets: 0,
            checklist_pct: null,
            calls_coached: 0,
          },
          o
        );
      window.__base = wb
        ? {
            close_rate: 38,
            avg_ticket: 4100,
            period: 'Jul-Sep 2026',
            source: 'Sales report',
            updated_by: 'Morgan Manager',
          }
        : {};
      window.__rpc = {
        pilot_scoreboard: async a => ({
          data: {
            timezone: 'America/Phoenix',
            pilot_start: wb ? '2026-11-02' : null,
            baseline: window.__base,
            weeks: [
              wk(3, {
                visits: 10,
                opportunity_calls: 6,
                sold: 2,
                close_rate: 33.3,
                avg_ticket: 5200,
                tickets: 2,
                checklist_pct: 82,
                calls_coached: 3,
              }),
              wk(2, {
                visits: 12,
                opportunity_calls: 7,
                sold: 3,
                close_rate: 42.9,
                avg_ticket: 6100,
                tickets: 3,
                checklist_pct: 88,
                calls_coached: 5,
              }),
              wk(1, {
                visits: 11,
                opportunity_calls: 5,
                sold: 3,
                close_rate: 60,
                avg_ticket: 6734,
                tickets: 3,
                checklist_pct: 93,
                calls_coached: 6,
              }),
              wk(0, {
                visits: 4,
                opportunity_calls: 2,
                sold: 1,
                close_rate: 50,
                avg_ticket: 617,
                tickets: 1,
                checklist_pct: 90,
                calls_coached: 1,
              }),
            ],
            pilot_total: {
              visits: 37,
              opportunity_calls: 20,
              close_rate: 45,
              avg_ticket: 5600,
              checklist_pct: 89,
              calls_coached: 15,
            },
          },
          error: null,
        }),
        set_pilot_baseline: async a => {
          window.__base = Object.assign({}, a.p_baseline, { updated_by: 'Morgan Manager' });
          return { data: window.__base, error: null };
        },
      };
    },
    [role, withBaseline]
  );
  await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ contentType: 'application/javascript', body: b });
  });
  await page.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(base + '#scoreboard');
  await page.waitForTimeout(1200);
  await page.click('[data-act=mstab][data-v=results]', { timeout: 2000 }).catch(() => {}); // a tech has no toggle
  return page;
}
// manager, no baseline yet
const m = await open('manager', false);
await m.waitForSelector('.sb-tile', { timeout: 6000 });
const t1 = await m.textContent('#app');
check('a Scoreboard tab', (await m.locator('#tab-scoreboard').count()) === 1);
check(
  'four measures, pilot to date',
  ['Close rate on opportunity calls', 'Average ticket', 'Checklist completion', 'Calls coached'].every(n =>
    t1.includes(n)
  ) &&
    /45%/.test(t1) &&
    /\$5,600/.test(t1) &&
    /89%/.test(t1)
);
check(
  'no baseline assumed: every tile says "Baseline: not entered yet"',
  (await m.locator('.sb-tile', { hasText: 'Baseline: not entered yet' }).count()) === 4 && !/vs\. baseline/.test(t1)
);
check(
  'weekly rows, newest first, the current week marked "so far"',
  (await m.locator('.rtable tbody tr').count()) === 4 &&
    /so far/.test(await m.textContent('.rtable tbody tr >> nth=0')) &&
    /60% \(3\/5\)/.test(t1)
);
check(
  'calls coached per week averages full weeks only',
  /4\.7\s*\/ week/.test(t1),
  (t1.match(/Calls coached[\s\S]{0,60}/) || [''])[0]
);
await m.screenshot({ path: '/tmp/shots/u18-scoreboard-empty.png', fullPage: true });
await m.click('[data-act=sbedit]');
await m.waitForSelector('#sbClose');
await m.fill('#sbClose', '38');
await m.fill('#sbTicket', '$4,100');
await m.fill('#sbPeriod', 'Jul-Sep 2026');
await m.fill('#sbSource', 'Sales report');
await m.fill('#sbStart', '2026-11-02');
await m.click('[data-act=sbsave]');
await m.waitForTimeout(800);
const call = (await m.evaluate(() => window.__sb.calls)).find(c => c[0] === 'set_pilot_baseline');
check(
  'a manager enters the baseline; blanks stay blank',
  call &&
    call[1].p_baseline.close_rate === 38 &&
    call[1].p_baseline.avg_ticket === 4100 &&
    !('checklist_pct' in call[1].p_baseline) &&
    !('calls_coached_per_week' in call[1].p_baseline) &&
    call[1].p_start === '2026-11-02',
  call
);
const t2 = await m.textContent('#app');
check(
  'with a baseline: compared tile by tile; the others still say not entered',
  /Baseline:\s*38%/.test(t2) &&
    /▲ 7 pts vs\. baseline/.test(t2) &&
    /▲ \$1,500 vs\. baseline/.test(t2) &&
    (await m.locator('.sb-tile', { hasText: 'Baseline: not entered yet' }).count()) === 2,
  t2.slice(0, 600)
);
await m.screenshot({ path: '/tmp/shots/u18-scoreboard.png', fullPage: true });
// pod leader: no baseline editing, no pod picker
const l = await open('lead', true);
await l.waitForSelector('.sb-tile', { timeout: 6000 });
check(
  'a pod leader cannot enter the baseline or pick another pod',
  !(await l.locator('[data-act=sbedit]').count()) && !(await l.locator('#sbTeam').count())
);
// tech: a plain note, no call to the server
const t = await open('tech', false);
check(
  'a tech sees a plain note, and the server is not asked',
  (await t.locator('#sbNotYou').count()) === 1 &&
    !(await t.evaluate(() => window.__sb.calls)).some(c => c[0] === 'pilot_scoreboard')
);
// demo mode
{
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push('demo: ' + e));
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(base + '#scoreboard');
  await p.waitForTimeout(1200);
  check('demo: no invented numbers (sign in to see the scoreboard)', !(await p.locator('.sb-tile').count()));
  await c.close();
}
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
