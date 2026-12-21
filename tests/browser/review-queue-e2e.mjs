// Upgrade 16: the review queue at the top of Visits, and the daily email's link straight to a call.
//  - safety first, then lowest score, then most missed; a praise card; "Reviewed" marker; pod checklist completion per person
//  - Last day / Last 7 days ask the server again; a card opens the call; #visit/<id> opens it directly (also after a hash change)
//  - techs see no queue; no customer names on the cards; demo mode unchanged
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const base = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const IID = '5d0c6c0e-1111-4222-8333-944455556666',
  IID2 = '6e1d7d1f-2222-4333-8444-a55566667777';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const errors = [];
async function open(hash, role) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(
    ([iid, role]) => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      if (role) localStorage.setItem('fake_role', role);
      const c = (id, why, extra) =>
        Object.assign(
          {
            id,
            employee: 'Jordan Ellis',
            track: 'tech',
            started_at: new Date(Date.now() - 5 * 3600e3).toISOString(),
            job: '48213',
            score: 41,
            required: 10,
            done: 9,
            missed_required: 1,
            safety: [],
            headline: 'Weak capacitor, thinking it over',
            why,
          },
          extra || {}
        );
      window.__rpc = {
        review_queue: async ({ p_days }) => ({
          data: {
            visits: p_days === 7 ? 23 : 5,
            checklist: { required: 40, done: 35, pct: 88 },
            by_member: [
              { employee: 'Jordan Ellis', visits: 3, pct: 90, avg_score: 71 },
              { employee: 'Sam Patel', visits: 2, pct: 85, avg_score: 66 },
            ],
            review: [
              c(iid, 'Safety: CO 35 ppm at the furnace', { safety: ['CO 35 ppm'], score: 80 }),
              c('x2', 'Lowest score: 41/100'),
              c('x3', '4 required items missed', { score: 88, done: 6 }),
            ],
            praise: c('x4', 'Best call: 96/100', {
              score: 96,
              reviewed: true,
              employee: 'Sam Patel',
              headline: 'Chose the Repair and protect plus option',
            }),
          },
          error: null,
        }),
      };
    },
    [IID, role]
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
  await page.route(/emqx|hivemq|supabase\.co\/realtime|fonts\.(googleapis|gstatic)/, r => r.abort());
  await page.goto(base + hash, { waitUntil: 'domcontentloaded' });
  return page;
}
const p1 = await open('#visits');
await p1.waitForSelector('.rq-card', { timeout: 8000 }).catch(() => {});
await p1.waitForTimeout(300);
const q = await p1.textContent('#reviewQueue').catch(() => '');
check(
  'queue at the top of Visits: 3 to review and 1 to praise',
  (await p1.locator('.rq-card').count()) === 4 && (await p1.locator('.rq-card.praise').count()) === 1,
  q.slice(0, 300)
);
check(
  'safety first, then lowest score, then most missed',
  (await p1.locator('.rq-card').first().getAttribute('class')).includes('safety') &&
    /Safety: CO 35 ppm[\s\S]*Lowest score: 41\/100[\s\S]*4 required items missed/.test(q)
);
check(
  '"Reviewed" marker on a call a leader scored',
  /Reviewed/.test(await p1.textContent('.rq-card.praise')) && !/Reviewed/.test(await p1.textContent('.rq-card.safety'))
);
check(
  'pod checklist completion, per person',
  /Pod checklist completion: 88%/.test(q) && /35 of 40 required items/.test(q) && /Sam Patel\s*85%/.test(q)
);
check(
  'the queue sits above the visits table',
  await p1.evaluate(() => {
    const a = document.getElementById('reviewQueue'),
      t = document.querySelector('.rtable');
    return !!(a && t && a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING);
  })
);
await p1.locator('#reviewQueue').screenshot({ path: '/tmp/shots/u16-queue.png' });
await p1.click('[data-act=rqdays][data-d="7"]');
await p1.waitForTimeout(500);
check(
  'Last 7 days asks the server for 7 days',
  (await p1.evaluate(() => window.__sb.calls)).some(c => c[0] === 'review_queue' && c[1].p_days === 7) &&
    /23 visits/.test(await p1.textContent('#reviewQueue'))
);
await p1.click('.rq-card >> nth=0');
await p1.waitForTimeout(800);
check(
  'a card opens the call',
  (await p1.evaluate(() => window.__sb.calls)).some(
    c => c[0] === 'interaction_bundle' && c[1].p_id === '5d0c6c0e-1111-4222-8333-944455556666'
  )
);
const p2 = await open('#visit/' + IID);
await p2.waitForTimeout(1500);
check(
  "the email's link opens the call directly",
  (await p2.evaluate(() => window.__sb.calls)).some(c => c[0] === 'interaction_bundle' && c[1].p_id === IID) &&
    (await p2.evaluate(() => V.view)) === 'visits'
);
await p2.evaluate(h => {
  location.hash = h;
}, '#visit/' + IID2);
await p2.waitForTimeout(800);
check(
  'a second link in the same tab opens that call',
  (await p2.evaluate(() => window.__sb.calls)).some(c => c[0] === 'interaction_bundle' && c[1].p_id === IID2)
);
const p3 = await open('#visits', 'tech');
await p3.waitForTimeout(1500);
check(
  'a tech sees no review queue',
  !(await p3.locator('#reviewQueue').count()) &&
    !(await p3.evaluate(() => window.__sb.calls)).some(c => c[0] === 'review_queue')
);
// demo mode: no queue, nothing breaks
{
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push('demo: ' + e));
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(base + '#visits');
  await p.waitForTimeout(1200);
  check('demo: no queue and no errors', !(await p.locator('#reviewQueue').count()));
  await c.close();
}
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
