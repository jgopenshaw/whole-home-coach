// Upgrade 30: their words through the job.
//  - in-home visit: the #1 priority, pains in their words and the upfront agreement go in the job notes and are saved with the visit (field_data.qe)
//  - a rehash call on the same job (call center): the phone asks earlier_words for the job, excluding this call, and the
//    Question coach opens with "When we met, you said ..." and shows what they said at the visit
//  - a new lead (no earlier words): the call center qualifies, no follow-up opener; inbound (CSR) calls: no coach by default
//  - the leader console builder reads the defaults by track
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 600);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 600));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
const say = (p, sp, text) =>
  p.evaluate(
    ([sp, text]) => {
      F.tx.push({ at: clock(), sp, text, si: curStep().id, step: curStep().title, o: {} });
      refresh();
    },
    [sp, text]
  );
const q = async p => (await p.textContent('#qeQ').catch(() => '')).trim();

const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
await block(p);
await p.addInitScript(() => {
  localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
  window.__fn = { questions: async () => ({ data: { ok: true, status: 'off' }, error: null }) };
  window.__rpc = {
    earlier_words: async a =>
      a.p_customer_ref === 'J-30'
        ? {
            data: {
              priority: 'My mom being okay in the heat',
              contract: 'agreed',
              pains: [{ topic: 'bills', quote: 'four hundred bucks in July', person: null }],
              at: '2026-12-01T15:00:00Z',
            },
          }
        : { data: null },
  };
});
await p.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fakeField }));
await p.route('**/js/config.js', async r => {
  const res = await r.fetch();
  let b = await res.text();
  b = b
    .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
    .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
  r.fulfill({ contentType: 'application/javascript', body: b });
});
await p.route('https://fake.supabase.co/**', r =>
  r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
);
await p.goto(FIELD);
await p.waitForFunction(() => window.Backend && Backend.status().signedIn, null, { timeout: 8000 });
await p.waitForTimeout(500);
await p.evaluate(() => {
  window.playStep = () => {};
});

// 1. the in-home visit: their words in the job notes and in the saved record
await p.evaluate(() => {
  useProcess(salesSeed());
  F = freshVisit({ id: 'J-31', home: 'Job 31', track: 'sales', real: true });
  F.consent = 'yes';
  F.screen = 'step';
  F.iid = Backend.uuid();
  F.data.f_bstyle = 'Step by step';
  F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
  V.view = 'visit';
  render();
});
await say(p, 'R', "Who in the house has the hardest time when it's hot?");
await say(p, 'H', "My mom lives with us. Her room is like an oven by five o'clock.");
await say(p, 'R', 'What does that do to her afternoons?');
await say(p, 'H', 'Honestly the bill was four hundred bucks in July and she still sweats in there.');
await p.evaluate(() => {
  const st = QEUI.state().st;
  st.priority = { text: 'My mom being okay in the heat', topic: 'household' };
  st.contract = 'agreed';
  refresh();
});
const rec = await p.evaluate(() => QEUI.record());
check(
  'the record keeps the #1 priority, the agreement, the buyer and the pains in their words',
  rec &&
    rec.priority === 'My mom being okay in the heat' &&
    rec.contract === 'agreed' &&
    rec.buyer === 'relater' &&
    rec.pains.some(x => /oven by five|four hundred bucks/.test(x.quote)) &&
    rec.pains.every(x => x.quote),
  rec
);
const notes = await p.evaluate(() => jobNotes());
check(
  'job notes: "In their words" with the #1 priority, a pain and the agreement',
  /In their words:/.test(notes) &&
    /#1 priority: "My mom being okay in the heat"/.test(notes) &&
    /oven by five|four hundred bucks/.test(notes) &&
    /Upfront agreement \(right company, right solution, fair price\): agreed/.test(notes),
  notes
);
check(
  'the earlier-words lookup ran for this job, excluding this visit',
  await p.evaluate(() =>
    window.__sb.calls.some(
      c => c[0] === 'rpc' && c[1] === 'earlier_words' && c[2].p_customer_ref === 'J-31' && c[2].p_exclude === F.iid
    )
  )
);

// 2. a rehash call on a job we visited: opens with their words
await p.evaluate(() => {
  useProcess(outboundSeed());
  F = freshVisit({ id: 'J-30', home: 'Job 30', track: 'outbound', real: true });
  F.consent = 'yes';
  F.screen = 'step';
  F.iid = Backend.uuid();
  F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
  V.view = 'visit';
  render();
});
await p.waitForFunction(() => F.qeEarlier && document.querySelector('#qeQ'), null, { timeout: 4000 }).catch(() => {});
await p.evaluate(() => refresh());
await p.waitForTimeout(100);
const q1 = await q(p);
check(
  'rehash call opens with "When we met, you said ..." in their words',
  q1 === 'When we met, you said "My mom being okay in the heat". Is that still going on?',
  q1
);
const card = await p.textContent('#qeCard').catch(() => '');
check(
  'the card shows what they said at the visit and the agreement',
  /What they said at the visit/.test(card) &&
    /four hundred bucks in July/.test(card) &&
    /Upfront agreement at the visit: agreed/.test(card),
  card
);
await p.screenshot({ path: '/tmp/shots/their-words-rehash.png' });
await say(p, 'R', q1);
await say(p, 'H', "Yeah, she's still at her sister's when it gets hot.");
const q2 = await q(p);
check(
  'then another pain they named, in their words',
  q2 === 'Last time you mentioned "four hundred bucks in July". How has that been since?',
  q2
);

// 3. a new lead: qualify, no follow-up opener; CSR: off by default
await p.evaluate(() => {
  useProcess(outboundSeed());
  F = freshVisit({ id: 'J-99', home: 'Job 99', track: 'outbound', real: true });
  F.consent = 'yes';
  F.screen = 'step';
  F.iid = Backend.uuid();
  F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
  V.view = 'visit';
  render();
});
await p.waitForTimeout(300);
await p.evaluate(() => refresh());
const conf = await p.evaluate(() => QEUI.conf(curStep()));
check(
  'a new lead: the call center qualifies, no follow-up opener',
  conf.on && conf.stage === 'qualify' && !/When we met/.test(await q(p)),
  [conf, await q(p)]
);
const csr = await p.evaluate(() => {
  useProcess(csrSeed());
  return visibleSteps().map(s => QEUI.conf(s, 'csr').on);
});
check(
  'inbound (CSR) calls: no Question coach by default',
  csr.every(x => !x),
  csr
);
const tech = await p.evaluate(() => [
  QEUI.conf({ key: 'present' }, 'tech').stage,
  QEUI.conf({ key: 'discovery' }, 'sales').stage,
  QEUI.conf({ key: 'discovery' }, 'outbound').stage,
]);
check(
  'defaults by track: tech present = reframe, sales discovery = uncover, outbound discovery = qualify',
  JSON.stringify(tech) === '["reframe","uncover","qualify"]',
  tech
);

check('no page errors', !errors.length, errors);
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL THEIR WORDS CHECKS PASSED');
