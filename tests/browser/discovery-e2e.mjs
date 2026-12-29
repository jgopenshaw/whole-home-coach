// Upgrade 32: the discovery score after each call.
//  - phone, My calls (signed in): "Your questions": the average discovery score and the trend, % open, the top habits with
//    the fix, the must-ask most often missed, each with "Practice this"; under each visit its score, best question and a
//    missed opening
//  - Practice this: the practice card opens with that focus, and the result says whether the habit showed up again
//  - phone, demo: a sample card
//  - console visit page: the discovery score by part, the best question and the missed doors with what they said and
//    the question to ask next time, each with a play button
//  - console scoreboard: the discovery tile and a weekly column
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 600);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 600));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g|supabase\.co\/realtime/, r => r.abort());
const signedIn = async (page, fake) => {
  await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ response: res, body: b });
  });
  await page.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
};
const V1 = '0a1b2c3d-1111-4222-8333-444455556666';
const CALLS = {
  visits: [
    {
      id: V1,
      track: 'sales',
      started_at: new Date(Date.now() - 20 * 3600e3).toISOString(),
      job: '48213',
      outcome: 'Follow-up scheduled',
      status: 'completed',
      score: 74,
      strengths: ['x'],
      improvements: ['y'],
      leader_notes: [],
    },
  ],
  commitment: null,
  week: { visits: 1, avg_score: 74, required: 10, done: 9 },
};
const DISC = {
  days: 30,
  calls: 5,
  avg: 66,
  avg_before: 58,
  questions: 40,
  open: 30,
  habits: { closed: 6, move_on: 2, stacked: 1 },
  missed_must: { bills: 3 },
  visits: [
    {
      id: V1,
      total: 64,
      tier: 'Developing',
      best: { text: 'What does a hot afternoon look like up there?' },
      missed: [{ topic: 'comfort', ask: 'How does that affect your daughter?' }],
    },
  ],
};

/* ---------- phone, signed in ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(
    ([c, d]) => {
      window.__rpc = {
        my_calls: async () => ({ data: c, error: null }),
        my_discovery: async () => ({ data: d, error: null }),
      };
    },
    [CALLS, DISC]
  );
  await signedIn(page, fakeField);
  await block(page);
  await page.goto(FIELD);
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
  await page.click('#tabbar [data-v=calls]');
  await page.waitForSelector('#mcQuestions', { timeout: 6000 });
  await page.waitForTimeout(300);
  const q = await page.textContent('#mcQuestions');
  check(
    'Your questions: average, trend, open share',
    /66\/100/.test(q) &&
      /average of 5 calls/.test(q) &&
      /▲ 8\s*vs\. the 30 days before/.test(q) &&
      /75% of your 40 questions were open/.test(q),
    q
  );
  check(
    'Your questions: top habits with the fix, and the must-ask most missed',
    /Closed questions\s*×6/.test(q) &&
      /Open it up/.test(q) &&
      /Moving on too soon\s*×2/.test(q) &&
      !/Stacked/.test(q) &&
      /Power bills not asked\s*on 3 of 5 calls/.test(q) &&
      (await page.locator('#mcQuestions [data-act=qpfocus]').count()) === 3,
    q
  );
  const row = await page.textContent(`[data-mc="${V1}"]`);
  check(
    'under the visit: discovery score, best question, a missed opening',
    /Discovery 64\/100 · Developing/.test(row) &&
      /Best question: “What does a hot afternoon look like up there\?”/.test(row) &&
      /Missed opening \(Comfort\)\. Next time: How does that affect your daughter\?/.test(row),
    row
  );
  await page
    .locator('#mcQuestions')
    .screenshot({ path: '/tmp/shots/u32-mycalls.png' })
    .catch(() => {});
  await page.click('#mcQuestions [data-act=qpfocus][data-k=closed]');
  await page.waitForSelector('#qpFocus', { timeout: 5000 });
  check(
    'Practice this: the practice card opens with the focus',
    /Your focus:\s*Closed questions: Open it up/.test(await page.textContent('#qpFocus'))
  );
  await page.click('#qpStart');
  await page.waitForSelector('#qpIn');
  check('the focus stays on screen while practicing', /Closed questions/.test(await page.textContent('#qpFocus')));
  const ask = async t => {
    const n = await page.locator('#qpTx .tx.ho').count();
    await page.fill('#qpIn', t);
    await page.click('#qpForm button');
    await page.waitForFunction(
      k => document.querySelectorAll('#qpTx .tx.ho').length > k && !document.querySelector('#qpIn').disabled,
      n,
      { timeout: 15000 }
    );
  };
  await ask('Is the system working okay?');
  await ask('What has the system been doing lately?');
  await page.click('#qpFinish');
  await page.waitForSelector('#qpFocusDone');
  check(
    'the result says whether the habit showed up',
    /Closed questions ×1 this run/.test(await page.textContent('#qpFocusDone')),
    await page.textContent('#qpFocusDone')
  );
  check('phone: no page errors', !errors.length, errors);
  await ctx.close();
}

/* ---------- phone, demo ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await block(page);
  await page.goto(FIELD);
  await page.waitForTimeout(800);
  await page.evaluate(() => setView('calls'));
  await page.waitForSelector('#mcQuestions');
  check(
    'demo: a sample Your questions card',
    /Your questions · Sample/.test(await page.textContent('#mcQuestions')) &&
      /Discovery 64\/100/.test(await page.textContent('#app'))
  );
  check('demo: no page errors', !errors.length, errors);
  await ctx.close();
}

/* ---------- console: the visit page and the scoreboard ---------- */
{
  const IID = '5d0c6c0e-1111-4222-8333-944455556666';
  const L = (s, sp, text) => ({
    start_ms: s * 1000,
    speaker: sp === 'R' ? 'employee' : 'customer',
    text,
    recording_id: 'r1',
  });
  const bundle = {
    interaction: { id: IID, started_at: '2026-07-14T20:00:00Z', track: 'sales', status: 'completed' },
    employee: { id: 'm-t', name: 'Tech A' },
    field_data: { job: { home: 'Job 7' }, data: { f_bstyle: 'Step by step' } },
    recordings: [],
    consent: [],
    coach: [],
    notes: [],
    options: [],
    steps: [],
    priorities: [],
    scores: [],
    checklist: [],
    insights: [],
    transcript: [
      L(1, 'R', 'What had you reach out to us?'),
      L(5, 'H', 'The upstairs is like an oven by five and my daughter sleeps up there.'),
      L(10, 'R', 'Okay. How old is the system?'),
      L(14, 'H', 'About 15 years.'),
      L(20, 'R', 'What has the system been costing you in repairs?'),
      L(25, 'H', 'We spent about $900 last summer.'),
      L(30, 'R', 'If nothing changes, what happens next summer?'),
      L(35, 'H', 'Honestly we might have to move her downstairs.'),
    ],
  };
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await signedIn(p, fakeCon);
  await p.addInitScript(b => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', 'manager');
    const wk = (n, o) =>
      Object.assign(
        {
          week_of: new Date(Date.now() - n * 7 * 864e5).toISOString().slice(0, 10),
          current: n === 0,
          visits: 5,
          opportunity_calls: 3,
          sold: 1,
          close_rate: 33.3,
          avg_ticket: 5000,
          tickets: 1,
          checklist_pct: 90,
          calls_coached: 2,
          discovery_avg: null,
          discovery_calls: 0,
        },
        o
      );
    window.__rpc = {
      interaction_bundle: async () => ({ data: b, error: null }),
      pilot_scoreboard: async () => ({
        data: {
          timezone: 'America/Phoenix',
          pilot_start: null,
          baseline: {},
          weeks: [wk(1, { discovery_avg: 61, discovery_calls: 4 }), wk(0, { discovery_avg: 72, discovery_calls: 3 })],
          pilot_total: {
            visits: 10,
            opportunity_calls: 6,
            close_rate: 33.3,
            avg_ticket: 5000,
            checklist_pct: 90,
            calls_coached: 4,
            discovery_avg: 66,
            discovery_calls: 7,
          },
        },
        error: null,
      }),
    };
  }, bundle);
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.waitForTimeout(400);
  await p.evaluate(iid => {
    V.view = 'visits';
    openVisit(iid);
  }, IID);
  await p.waitForSelector('#visitQe', { timeout: 8000 }).catch(() => {});
  const c = await p.textContent('#visitQe').catch(() => '');
  check(
    'visit page: the discovery score by part',
    /\d+\/100 · (Strong discovery|Solid discovery|Developing|Surface only)/.test(await p.textContent('#dqTotal')) &&
      /Open questions/.test(c) &&
      /Must-asks covered/.test(c) &&
      /Depth \(the ladder\)/.test(c) &&
      /Doors followed/.test(c) &&
      /Recap and #1 priority/.test(c) &&
      /Habits/.test(c),
    c
  );
  check(
    'visit page: the best question with a play button',
    /Best question\s*“If nothing changes, what happens next summer\?”/.test(
      await p.textContent('#dqBest').catch(() => '')
    ) && (await p.locator('#dqBest [data-act=recseek][data-ms="30000"]').count()) === 1,
    await p.textContent('#dqBest').catch(() => '')
  );
  const miss = await p.textContent('#dqMissed').catch(() => '');
  check(
    'visit page: a missed door with what they said and what to ask next time',
    /They said: “The upstairs is like an oven by five and my daughter sleeps up there\.”/.test(miss) &&
      /Ask next time: How does that affect your daughter\?/.test(miss) &&
      (await p.locator('#dqMissed [data-act=recseek][data-ms="5000"]').count()) === 1,
    miss
  );
  await p
    .locator('#visitQe')
    .screenshot({ path: '/tmp/shots/u32-visit.png' })
    .catch(() => {});
  await p.evaluate(() => {
    V.view = 'scoreboard';
    SB.tab = 'results';
    renderScoreboard();
  });
  await p.waitForSelector('.sb-tile', { timeout: 8000 });
  const sb = await p.textContent('#app');
  check(
    'scoreboard: a discovery tile and a weekly column',
    /Discovery score\s*66\/100/.test(sb) &&
      /New with the Question Engine · 7 calls/.test(sb) &&
      /72 \(3\)/.test(sb) &&
      /61 \(4\)/.test(sb),
    (sb.match(/Discovery score[\s\S]{0,120}/) || [''])[0]
  );
  check('console: no page errors', !errors.length, errors);
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL DISCOVERY CHECKS PASSED');
