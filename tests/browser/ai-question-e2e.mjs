// Upgrade 29: the AI's live next question on the iPad.
//  - signed in, consent given: a homeowner answer asks the function "questions" (action=next) with the stage, step, buyer,
//    the last lines, the call state and the rules engine's pick; the rules question shows at once and the AI's replaces it,
//    marked "AI", with its alternates
//  - the phone checks the six rules again: a leading AI question is never shown
//  - slow (over 2.5 s): the rules question stays, and the late answer is ignored
//  - stale: the rep already asked before the AI answered: no swap
//  - at most one call every 6 seconds
//  - outside AI off for the company ("blocked"): no more calls; no consent: no call; demo mode: no call
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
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
const calls = p =>
  p.evaluate(
    () => window.__sb.calls.filter(c => c[0] === 'fn' && c[1] === 'questions' && c[2].action === 'next').length
  );

const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
await block(p);
await p.addInitScript(() => {
  localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
  // the fake function: window.__qmode picks how it answers
  window.__fn = {
    questions: async b => {
      const m = window.__qmode || 'good',
        wait = ms => new Promise(r => setTimeout(r, ms));
      if (m === 'blocked') return { data: { ok: true, status: 'blocked' }, error: null };
      if (m === 'slow') await wait(3500);
      if (m === 'stale') await wait(1200);
      if (m === 'leading')
        return {
          data: {
            ok: true,
            status: 'answered',
            question: 'Are you happy with how your mom handles the heat?',
            rung: 'effect',
            topic: 'household',
            why: 'x',
            alternates: [],
          },
          error: null,
        };
      return {
        data: {
          ok: true,
          status: 'answered',
          question: 'What does a hot afternoon look like for your mom?',
          rung: 'effect',
          topic: 'household',
          why: 'She named her mom',
          alternates: [{ text: 'Who has it hardest when it gets hot?', style: 'softer' }],
        },
        error: null,
      };
    },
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
const start = (consent = 'yes') =>
  p.evaluate(c => {
    useProcess(salesSeed());
    F = freshVisit({ id: 'J-29', home: 'Job 29', track: 'sales', real: true });
    F.consent = c;
    F.screen = 'step';
    F.iid = Backend.uuid();
    F.data.f_bstyle = 'Step by step';
    F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
    V.view = 'visit';
    render();
  }, consent);

// a good AI answer replaces the rules question, marked AI
await start();
await say(p, 'R', "Who in the house has the hardest time when it's hot?");
await say(p, 'H', "My mom lives with us. She's 82 and the heat really gets to her.");
const rulesQ = await q(p);
check('the rules question shows at once', /your mom/i.test(rulesQ), rulesQ);
await p.waitForSelector('#qeAi', { timeout: 3000 }).catch(() => {});
check(
  "the AI's question replaces it, marked AI",
  (await q(p)) === 'What does a hot afternoon look like for your mom?' && (await p.locator('#qeAi').count()) === 1,
  await p.textContent('#qeCard')
);
const body = await p.evaluate(() => window.__sb.calls.filter(c => c[0] === 'fn' && c[1] === 'questions').pop()[2]);
check(
  'the call carries the stage, step, buyer, consent, the last lines, the call state and the rules pick',
  body.action === 'next' &&
    body.stage === 'uncover' &&
    /discovery/i.test(body.step) &&
    body.buyer === 'relater' &&
    body.consent === true &&
    body.track === 'sales' &&
    body.lines.length === 2 &&
    body.lines[1].who === 'homeowner' &&
    /mom lives with us/.test(body.lines[1].text) &&
    body.state.must.length === 5 &&
    body.state.asked.includes('household') &&
    body.state.quotes.some(x => /mom/.test(x)) &&
    body.rules &&
    /your mom/i.test(body.rules.question) &&
    body.buyer_data.f_bstyle === 'Step by step' &&
    body.interaction_id,
  body
);
await p.click('[data-act=qealt]');
check("the AI's alternates show", /Who has it hardest when it gets hot\?/.test(await p.textContent('#qeCard')));
await p.click('[data-act=qeasked]');
check('asking it works as before (pause)', /Pause|Let them answer/.test(await p.textContent('#qeCard')));
const snap = await p.evaluate(() => LIVE.snapshot().qe);
check('the live monitor knows it came from the AI', snap && snap.wait === true, snap);
await p.screenshot({ path: '/tmp/shots/u29-ai.png' });

// a leading AI question is never shown (the phone checks the rules again)
await p.waitForTimeout(6100);
await p.evaluate(() => {
  window.__qmode = 'leading';
});
await say(p, 'H', 'It was awful. We took her to urgent care last time.');
const before = await q(p);
await p.waitForTimeout(800);
check(
  'a leading AI question is never shown',
  (await q(p)) === before && !/happy with/i.test(await q(p)) && (await p.locator('#qeAi').count()) === 0,
  await q(p)
);

// at most one call every 6 seconds
const n1 = await calls(p);
await p.evaluate(() => {
  window.__qmode = 'good';
});
await say(p, 'H', 'She gets dizzy when it is hot.');
await p.waitForTimeout(500);
check('at most one call every 6 seconds', (await calls(p)) === n1, [n1, await calls(p)]);

// slow: the rules question stays, the late answer is ignored
await p.waitForTimeout(6100);
await p.evaluate(() => {
  window.__qmode = 'slow';
});
await say(p, 'H', 'Honestly the whole summer was rough on her.');
const slowRules = await q(p);
await p.waitForTimeout(4200);
check(
  'slow AI (over 2.5 s): the rules question stays, the late answer is ignored',
  (await q(p)) === slowRules && (await p.locator('#qeAi').count()) === 0,
  await q(p)
);

// stale: the rep asks before the AI answers
await p.waitForTimeout(2000);
await p.evaluate(() => {
  window.__qmode = 'stale';
});
await say(p, 'H', 'I worry about her every July.');
await say(p, 'R', 'What happened last time it went out?');
await p.waitForTimeout(1600);
check(
  'stale: the rep already asked, so no swap',
  (await p.locator('#qeAi').count()) === 0 && /Pause|Let them answer/.test(await p.textContent('#qeCard')),
  await p.textContent('#qeCard')
);

// outside AI off for the company: no more calls
await p.waitForTimeout(6100);
await p.evaluate(() => {
  window.__qmode = 'blocked';
});
await say(p, 'H', 'She was at urgent care for hours.');
await p.waitForTimeout(400);
const nb = await calls(p);
await p.waitForTimeout(6100);
await say(p, 'H', 'It was a long day.');
await p.waitForTimeout(400);
check('outside AI off ("blocked"): no more calls this session', (await calls(p)) === nb, [nb, await calls(p)]);
check('the rules question keeps working without the AI', (await q(p)).length > 5, await p.textContent('#qeCard'));
check('signed in: no page errors', errors.length === 0, errors);
await ctx.close();

// no consent: no call
{
  const c2 = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const p2 = await c2.newPage();
  const e2 = [];
  p2.on('pageerror', e => e2.push(String(e)));
  await block(p2);
  await p2.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    window.__fn = {
      questions: async () => ({
        data: {
          ok: true,
          status: 'answered',
          question: 'What else?',
          rung: 'facts',
          topic: 'general',
          why: 'x',
          alternates: [],
        },
        error: null,
      }),
    };
  });
  await p2.route('**/js/vendor/supabase.js', r =>
    r.fulfill({ contentType: 'application/javascript', body: fakeField })
  );
  await p2.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ contentType: 'application/javascript', body: b });
  });
  await p2.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
  await p2.goto(FIELD);
  await p2.waitForFunction(() => window.Backend && Backend.status().signedIn, null, { timeout: 8000 });
  await p2.waitForTimeout(400);
  await p2.evaluate(() => {
    useProcess(salesSeed());
    F = freshVisit({ id: 'J-30', home: 'Job 30', track: 'sales', real: true });
    F.consent = 'no';
    F.screen = 'step';
    F.iid = Backend.uuid();
    F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
    V.view = 'visit';
    render();
  });
  await say(p2, 'H', 'It gets really hot upstairs.');
  await p2.waitForTimeout(600);
  check('no consent: the conversation never goes to the AI', (await calls(p2)) === 0);
  check('no consent: no page errors', e2.length === 0, e2);
  await c2.close();
}
// demo: no call
{
  const c3 = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const p3 = await c3.newPage();
  const e3 = [];
  p3.on('pageerror', e => e3.push(String(e)));
  await block(p3);
  await p3.goto(FIELD);
  await p3.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p3.reload();
  await p3.waitForTimeout(600);
  await p3.click('[data-act=openjob] >> nth=0');
  await p3.waitForTimeout(300);
  await p3.evaluate(() => {
    F.consent = 'yes';
  });
  await p3.click('[data-act=start]');
  await p3.evaluate(() => {
    window.__aiCalls = 0;
    F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
    renderField();
  });
  await say(p3, 'H', 'My mom lives with us and the heat really gets to her.');
  await p3.waitForTimeout(400);
  check('demo: rules only, no AI pill', (await p3.locator('#qeAi').count()) === 0 && (await q(p3)).length > 5);
  check('demo: no page errors', e3.length === 0, e3);
  await c3.close();
}

await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL PASS');
