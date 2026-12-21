// Part 20: the console's Call review card (post-call AI review), and companies with outside AI switched off.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const v = { v: 1, model: 'claude-haiku-5-5' };
const BUNDLE = {
  interaction: { id: 'i1', started_at: new Date().toISOString(), track: 'sales', status: 'completed' },
  employee: { id: 'm1', name: 'Jordan Ellis' },
  field_data: { job: { home: 'Job 48213' } },
  recordings: [],
  transcript: [],
  consent: [],
  checklist: [],
  coach: [],
  notes: [],
  options: [],
  steps: [
    {
      step_id: 'ss_disc',
      step_title: 'Discovery',
      event: 'missed',
      actor: 'ai',
      detail: { what: 'Never asked how long they plan to stay', post_call: true },
    },
  ],
  priorities: [
    {
      topic: 'upstairs comfort',
      rank: 1,
      source: 'ai',
      evidence: [{ text: 'The upstairs is way too hot', at: '1:05', why: 'Raised three times, stressed' }],
    },
    { topic: 'comfort', rank: 1, source: 'rule' },
  ],
  scores: [
    {
      scorecard: 'sales_100',
      scored_by: 'ai',
      total: 72,
      max: 100,
      tier: 'Developing / needs tuning',
      items: [
        {
          id: 'drivers',
          points: 8,
          max: 10,
          cat: 'disc',
          label: 'Uncovered emotional and practical drivers',
          reason: 'Asked about comfort and bills',
          quote: 'what made today the day',
          at: '0:40',
        },
      ],
      strengths: ['Tied the options to the upstairs'],
      improvements: ['Ask how long they plan to stay'],
    },
  ],
  insights: [
    {
      kind: 'objection',
      source: 'ai',
      payload: {
        ...v,
        objection: 'Price higher than expected',
        type: 'price',
        response: 'Showed the monthly option',
        resolved: false,
        quote: "That's more than I expected",
        at: '16:05',
      },
    },
    {
      kind: 'buying_signal',
      source: 'ai',
      payload: { ...v, signal: 'Asked about install dates', quote: 'How soon could you do it?', at: '18:10' },
    },
    {
      kind: 'followup_action',
      source: 'ai',
      payload: { ...v, what: 'Call back with financing options', who: 'employee', when: 'Thursday' },
    },
    { kind: 'risk', source: 'ai', payload: { ...v, risk: 'Spouse not part of the decision yet', quote: '' } },
    {
      kind: 'marketing_segment',
      source: 'ai',
      payload: {
        ...v,
        segment: 'aging system, comfort-driven',
        interests: ['heat pump'],
        equipment_age_years: 14,
        timeline: 'before summer',
        financing_interest: true,
      },
    },
  ],
};
const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript(b => {
  localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
  localStorage.setItem('fake_role', 'lead');
  window.__rpc = {
    interaction_bundle: async () => ({
      data: window.__noReview
        ? Object.assign({}, b, {
            insights: [],
            scores: [],
            steps: [],
            priorities: b.priorities.filter(p => p.source !== 'ai'),
          })
        : b,
      error: null,
    }),
  };
  window.__fn = {
    followup: async () => ({ data: { ok: true, status: 'blocked', review: 'blocked' }, error: null }),
    copilot: async () => ({ data: { ok: true, status: 'blocked' }, error: null }),
  };
}, BUNDLE);
await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
await page.route('**/js/config.js', async r => {
  const res = await r.fetch();
  let b = await res.text();
  b = b
    .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
    .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
  r.fulfill({ contentType: 'application/javascript', body: b });
});
await page.route(/emqx|hivemq|supabase\.co\/realtime|fonts\.g/, r => r.abort());
await page.goto(CON);
await page.waitForFunction(() => window.Backend && Backend.status().signedIn);
await page.evaluate(() => {
  V.view = 'visits';
  openVisit('i1');
});
await page.waitForSelector('h3:has-text("Call review")', { timeout: 8000 });
const card = await page.locator('.card', { has: page.locator('h3:has-text("Call review")') }).textContent();
check('Call review card: AI score and tier', /72 \/ 100 · Developing \/ needs tuning/.test(card));
check(
  'what matters most, with the quote and time',
  /upstairs comfort/.test(card) &&
    /Raised three times, stressed/.test(card) &&
    /"The upstairs is way too hot" 1:05/.test(card) &&
    !/^comfort/m.test(card)
);
check(
  'objections (open or resolved), buying signals, follow-ups, risks',
  /Open\s*Price higher than expected · answered: Showed the monthly option/.test(card) &&
    /Asked about install dates/.test(card) &&
    /Call back with financing options · employee · Thursday/.test(card) &&
    /Spouse not part of the decision yet/.test(card)
);
check(
  'steps not covered and a marketing profile without names',
  /Discovery: Never asked how long they plan to stay/.test(card) &&
    /aging system, comfort-driven · interested in heat pump · before summer · asked about financing/.test(card)
);
check(
  'the scorecard line with reason and quote; strengths and the one habit',
  /8\/10 Discovery: Uncovered emotional and practical drivers · Asked about comfort and bills/.test(card) &&
    /Tied the options to the upstairs/.test(card) &&
    /Work on next\s*Ask how long they plan to stay/.test(card)
);
check(
  'the AI score is labeled as AI in the scores list',
  /Sales call score \(AI\)/.test(await page.textContent('#app'))
);
await page
  .locator('.card', { has: page.locator('h3:has-text("Call review")') })
  .screenshot({ path: '/tmp/shots/p20-call-review.png' });
await page.click('#sumCard [data-act=recsum]');
await page.waitForTimeout(500);
check(
  'a company with outside AI off: says so plainly',
  /AI is switched off for this company/.test(await page.textContent('#sumCard'))
);
await page.evaluate(() => {
  window.__noReview = true;
  openVisit('i1');
});
await page.waitForTimeout(800);
check('no review yet: no empty card', !(await page.locator('h3:has-text("Call review")').count()));
// the copilot stays quiet for a blocked company
await page.evaluate(() => {
  REMOTE.p1 = {
    seen: Date.now(),
    s: {
      v: 1,
      iid: 'x',
      tech: 'Jordan Ellis',
      job: { home: 'Job 1' },
      screen: 'step',
      t0: Date.now(),
      idx: 1,
      of: 3,
      stepLabel: 'Options',
      steps: [],
      tx: [],
      miss: [],
      coach: [{ from: 'me', text: 'Can I discount?', t: Date.now() }],
      waiting: true,
      proc: { track: 'tech' },
    },
  };
  V.view = 'monitor';
  V.mon = 'r:p1';
  renderMonitor();
});
await page.waitForTimeout(800);
check(
  'coach drafts: quiet for a company with outside AI off',
  !(await page.locator('.cp').count()) && /is waiting on your answer/.test(await page.textContent('#app'))
);
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
