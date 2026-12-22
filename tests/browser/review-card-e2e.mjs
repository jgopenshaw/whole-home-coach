// Upgrade 12: the console's Review card on a visit, scored from the full recording.
//  - score and tier, who scored it, what went well and what to work on
//  - the customer's top priorities, each with a play button into the right recording at the right moment
//  - options shown and chosen, missed steps, talk time, every score line with its moment and the line said there
//  - "Score again" asks the server (function "rescore") and shows the new score
//  - the leader's own score comes first; demo mode unchanged
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const base = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};

const fixture = () => {
  const T0 = '2026-12-12T15:00:00.000Z',
    R2 = '2026-12-12T15:20:00.000Z';
  const lines = [
    {
      label: 'Process adherence',
      id: 'adherence',
      max: 25,
      pts: 21,
      why: '6 of 7 required items recorded; missed: Static pressure.',
      moment: null,
    },
    {
      label: 'Discovery',
      id: 'discovery',
      max: 15,
      pts: 15,
      why: 'Their concern is on record in their words; asked how long they plan to stay and who decides; 2 open questions before the findings.',
      moment: { ms: 66000, rid: 'r1', at: '01:06' },
    },
    {
      label: 'Listening for priorities',
      id: 'listening',
      max: 15,
      pts: 15,
      why: 'Came back to "comfort" when presenting.',
      moment: { ms: 905000, rid: 'r1', at: '15:05' },
    },
    {
      label: 'Presenting options',
      id: 'options',
      max: 20,
      pts: 20,
      why: '3 options shown; monthly payments shown.',
      moment: null,
    },
    {
      label: 'Objection handling',
      id: 'objections',
      max: 10,
      pts: 6,
      why: 'Asked what was behind the objection; offered a discount before holding the price.',
      moment: { ms: 960000, rid: 'r1', at: '16:00' },
    },
    {
      label: 'Closing',
      id: 'closing',
      max: 15,
      pts: 15,
      why: 'Outcome recorded; asked for a decision; next step set.',
      moment: { ms: 1305000, rid: 'r2', at: '21:45' },
    },
  ];
  let n = 0;
  const bundle = () => ({
    interaction: { id: 'i1', started_at: T0, track: 'tech', status: 'completed' },
    employee: { id: 'm-t', name: 'Tech A' },
    field_data: { job: { home: 'Job 7731' } },
    recordings: [
      {
        id: 'r1',
        started_at: T0,
        source: 'native_ios',
        status: 'transcribed',
        full_path: 'p/r1.aac',
        chunks_received: 40,
        duration_ms: 1100000,
        gaps: [],
      },
      {
        id: 'r2',
        started_at: R2,
        source: 'native_ios',
        status: 'transcribed',
        full_path: 'p/r2.aac',
        chunks_received: 10,
        duration_ms: 300000,
        gaps: [],
      },
    ],
    transcript: [
      {
        start_ms: 66000,
        end_ms: 70000,
        speaker: 'customer',
        text: 'The upstairs bedrooms are too hot.',
        recording_id: 'r1',
        source: 'server_final',
        relevance: 'conversation',
        id: 1,
      },
      {
        start_ms: 960000,
        end_ms: 962000,
        speaker: 'customer',
        text: "That's more than I expected.",
        recording_id: 'r1',
        source: 'server_final',
        relevance: 'conversation',
        id: 2,
      },
      {
        start_ms: 105000,
        end_ms: 108000,
        speaker: 'employee',
        text: 'Which option would you like to go with?',
        recording_id: 'r2',
        source: 'server_final',
        relevance: 'conversation',
        id: 3,
      },
    ],
    consent: [{ decision: 'granted', method: 'verbal', at: T0 }],
    steps: [],
    checklist: [],
    coach: [],
    notes: [],
    insights: [],
    options: [
      { title: 'Repair', price: 450, chosen: false },
      { title: 'Repair and protect', price: 1450, chosen: true },
      { title: 'Replace', price: 11800, chosen: false },
    ],
    priorities: [
      {
        topic: 'comfort',
        weight: 5.5,
        rank: 1,
        source: 'transcript',
        evidence: [{ ms: 66000, rid: 'r1', at: '01:06', text: 'The upstairs bedrooms are too hot.', loud: true }],
      },
      {
        topic: 'bills',
        weight: 2,
        rank: 2,
        source: 'transcript',
        evidence: [{ ms: 70000, rid: 'r1', at: '01:10', text: 'Our bill was $412.' }],
      },
      { topic: 'noise', weight: 1, rank: 3, source: 'rule', evidence: [] },
    ],
    scores: [
      { scorecard: 'tech_visit', scored_by: 'rule', total: 70, max: 100, tier: 'Developing', items: { lines: [] } },
      {
        scorecard: 'tech_visit',
        scored_by: 'transcript',
        total: window.__rescored ? 88 : 92,
        max: 100,
        tier: 'Strong',
        strengths: ['Discovery: Their concern is on record in their words.', 'Closing: Outcome recorded.'],
        improvements: ['Hold the price and restate the value before any discount.'],
        items: { lines, missed: [{ step: 'Inspect the system', items: ['Static pressure'] }] },
      },
      {
        scorecard: 'talk_time',
        scored_by: 'transcript',
        total: 46,
        max: 100,
        items: {
          employee_pct: 46,
          longest_ms: 42000,
          longest_at: { ms: 905000, rid: 'r1', at: '15:05' },
          talkovers: 1,
          talkover_at: [{ ms: 961000, rid: 'r1', at: '16:01' }],
        },
      },
      ...(window.__leader ? [{ scorecard: 'leader', scored_by: 'leader', total: 88, max: 100 }] : []),
    ],
  });
  window.__rpc = { interaction_bundle: async () => ({ data: bundle(), error: null }) };
};
const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript(() => localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' })));
await page.addInitScript(fixture);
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
await page.goto(base);
await page.waitForTimeout(800);
await page.evaluate(() => {
  V.view = 'visits';
  openVisit('i1');
});
await page.waitForSelector('#reviewCard', { timeout: 8000 });
const card = await page.textContent('#reviewCard');
check(
  'score from the full recording comes before the phone score',
  /92\s*\/ 100/.test(card) && /From the full recording/.test(card) && /Strong/.test(card),
  card.slice(0, 200)
);
check(
  'what they did well and what to work on',
  /Discovery: Their concern is on record/.test(card) && /Hold the price and restate the value/.test(card)
);
check(
  'top priorities (from the full recording) with their quote',
  /Comfort: rooms too hot, cold or uneven/.test(card) &&
    /Energy bills/.test(card) &&
    !/Noise/.test(card.split('What mattered most')[1].split('Options shown')[0]) &&
    /with emphasis/.test(card)
);
check('options shown and the one chosen', /Chosen\s*Repair and protect/.test(card) && /\$11,800/.test(card));
check('missed steps', /Inspect the system · Static pressure/.test(card));
check('talk time', /talked 46%, the customer 54%/.test(card) && /Talked over the customer 1×/.test(card));
check(
  'every score line with points and reason',
  [
    'Process adherence',
    'Discovery',
    'Listening for priorities',
    'Presenting options',
    'Objection handling',
    'Closing',
  ].every(l => card.includes(l)) && /21 \/ 25/.test(card)
);
check(
  'a moment shows the line said there (from the transcript)',
  /"That's more than I expected."/.test(card) && /"Which option would you like to go with\?"/.test(card)
);
// play buttons seek the right recording at the right time (recording 2 started 20 minutes into the visit)
await page.evaluate(() => {
  window.__seeks = [];
  for (const a of document.querySelectorAll('audio')) {
    Object.defineProperty(a, 'currentTime', {
      set(v) {
        window.__seeks.push([a.id, v]);
      },
      get() {
        return 0;
      },
      configurable: true,
    });
    a.play = () => Promise.resolve();
  }
});
await page.click('#reviewCard [data-topic="comfort"] [data-act=recplay]');
await page.click('#reviewCard [data-act=recplay][data-ms="1305000"]');
const seeks = await page.evaluate(() => window.__seeks);
check(
  'play button: priority quote in recording 1 at 1:06',
  JSON.stringify(seeks[0]) === JSON.stringify(['aud_r1', 66]),
  seeks
);
check(
  'play button: closing moment in recording 2 at 1:45 into it',
  JSON.stringify(seeks[1]) === JSON.stringify(['aud_r2', 105]),
  seeks
);
await page.click('[data-act=recseek][data-rid="r2"]');
check(
  'transcript line plays in its own recording',
  JSON.stringify((await page.evaluate(() => window.__seeks))[2]) === JSON.stringify(['aud_r2', 105]),
  await page.evaluate(() => window.__seeks)
);
await page.locator('#reviewCard').screenshot({ path: '/tmp/shots/u12-review.png' });
// Score again
await page.evaluate(() => {
  window.__rescored = true;
});
await page.click('#reviewCard [data-act=rescore]');
await page.waitForSelector('text=Scored again just now.', { timeout: 5000 }).catch(() => {});
const call = (await page.evaluate(() => window.__sb.calls)).find(c => c[0] === 'fn' && c[1] === 'rescore');
check('Score again calls the server with the visit', call && call[2].interaction_id === 'i1', call);
check(
  'the new score shows',
  /88\s*\/ 100|Scored again just now/.test(await page.textContent('#reviewCard')) &&
    /88\s*\/ 100/.test(await page.textContent('#reviewCard')),
  (await page.textContent('#reviewCard')).slice(0, 160)
);
// the leader's own score comes first
await page.evaluate(() => {
  window.__leader = true;
  window.__rescored = false;
  openVisit('i1');
});
await page.waitForSelector('#reviewCard');
await page.waitForTimeout(300);
const c2 = await page.textContent('#reviewCard');
check("the leader's own score comes first", /88\s*\/ 100/.test(c2) && /Your score/.test(c2), c2.slice(0, 160));
check('no page errors', !errors.length, errors);
await ctx.close();
{
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(base);
  await p.waitForTimeout(1200);
  for (const v of ['monitor', 'visits', 'coaching', 'settings']) {
    await p.evaluate(v => {
      try {
        setView(v);
      } catch (x) {
        V.view = v;
      }
    }, v);
    await p.waitForTimeout(200);
  }
  check('demo mode: no errors', !e.length, e);
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
