// Upgrade 27: practice questions.
//  - phone (demo): the practice card on Coaching; pick a card and a buyer type; the scripted homeowner answers;
//    a closed question gets a short answer and a flag with a better question; the hidden fact only comes out when a
//    question finds it; "Coach, what next?" shows the next question for this buyer; Finish scores out of 100 with
//    the habits to work on; the score is kept on the phone and shows on My calls
//  - phone (signed in): the AI plays the homeowner (function "questions"), with the card, buyer, line and mood;
//    when the company has outside AI off the scripted homeowner answers instead; the saved row holds numbers and
//    fixed labels only (no words)
//  - console: the visit page shows the person's practice runs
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
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
const cfg = async page =>
  page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ contentType: 'application/javascript', body: b });
  });
const ask = async (page, q) => {
  const n = await page.locator('#qpTx .tx.ho').count();
  await page.fill('#qpIn', q);
  await page.click('#qpForm button');
  await page.waitForFunction(
    k => document.querySelectorAll('#qpTx .tx.ho').length > k && !document.querySelector('#qpIn').disabled,
    n,
    { timeout: 15000 }
  );
};
const lastHo = async page => (await page.locator('#qpTx .tx.ho').last().textContent()).trim();

// ---------- phone, demo ----------
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await block(page);
  await page.goto(FIELD + '#coaching');
  await page.waitForSelector('#qpCard', { timeout: 8000 });
  const pick = await page.textContent('#qpCard');
  check(
    'demo: practice card on the Coaching page',
    /Practice your questions/.test(pick) && /Practice homeowner/.test(pick) && /Only your score is saved/.test(pick),
    pick.slice(0, 300)
  );
  check('demo: six scenario cards', (await page.locator('#qpCard [data-act=qpcard]').count()) === 6);
  await page.click('#qpCard [data-act=qpcard][data-k=F]');
  await page.click('#qpCard [data-act=qpbuyer][data-k=driver]');
  check(
    'demo: the buyer type explains how to ask',
    /Get to the point: Short and results-first/.test(await page.textContent('#qpCard'))
  );
  await page.click('#qpStart');
  await page.waitForSelector('#qpIn');
  check(
    'demo: the run says the card and the buyer',
    /Card F · Run it till it dies · playing the homeowner as: Get to the point/.test(await page.textContent('#qpCard'))
  );
  // a closed question: a short answer, a flag and a better question
  await ask(page, 'Did it have any problems?');
  const flag = await page
    .locator('#qpTx .qp-flag')
    .first()
    .textContent()
    .catch(() => '');
  check('demo: a closed question is flagged with a fix', /Closed\./.test(flag) && /Open it up/.test(flag), flag);
  check(
    'demo: and a better question to try',
    (await page.locator('#qpTx .qp-better').count()) >= 1,
    await page.textContent('#qpTx')
  );
  check(
    'demo: the closed question gets a short answer',
    (await lastHo(page)).split(/\s+/).length <= 8,
    await lastHo(page)
  );
  // a good open question, then the one that finds the hidden fact
  await ask(page, "What's your plan if it goes out in July?");
  check(
    'demo: the mom is not mentioned before the right question',
    !/mom|mother/i.test(await page.textContent('#qpTx')),
    await page.textContent('#qpTx')
  );
  await ask(page, "Who in the house has the hardest time when it's hot?");
  check(
    'demo: the right question finds the hidden fact',
    /my mom lives with us/i.test(await lastHo(page)) && /Hidden fact found/.test(await lastHo(page)),
    await lastHo(page)
  );
  await page.click('#qpCoachBtn');
  const coach = await page.textContent('#qpCoach');
  check(
    'demo: Coach suggests the next question, about the person they named',
    /Coach suggests/.test(coach) && /your mom/i.test(coach),
    coach
  );
  await ask(page, 'What happened with your mom last time?');
  await ask(page, 'If nothing changes, what does next summer look like?');
  await page.click('#qpFinish');
  await page.waitForSelector('#qpScore');
  const done = await page.textContent('#qpCard');
  const score = +((await page.textContent('#qpScore')).match(/\d+/) || [0])[0];
  check(
    'demo: scored out of 100 with six lines',
    score > 0 &&
      score <= 100 &&
      [
        'Must-asks for this buyer',
        'Dug three deep',
        'Open, neutral questions',
        'One question, then stop',
        'Stayed curious',
        'Found the hidden fact',
      ].every(l => done.includes(l)),
    done.slice(0, 400)
  );
  check(
    'demo: the closed question shows under Work on',
    /Work on/.test(done) && /Closed questions ×1/.test(done),
    done
  );
  check(
    'demo: score kept on this phone',
    /Score saved on this phone/.test(done) &&
      (await page.evaluate(() => (Services.store.get('whcoach_practice_runs', []) || []).length)) === 1
  );
  const row = await page.evaluate(() => Services.store.get('whcoach_practice_runs', [])[0]);
  check(
    'demo: the saved run holds numbers and labels only',
    row.card === 'F' &&
      row.buyer === 'driver' &&
      row.score === score &&
      row.n_closed === 1 &&
      !Object.values(row).some(v => typeof v === 'string' && /mom|summer|problems/i.test(v)),
    row
  );
  await page.screenshot({ path: '/tmp/shots/u27-practice-done.png', fullPage: true });
  // My calls shows this week's practice
  await page.click('#tabbar [data-v=calls]');
  await page.waitForSelector('#mcPractice');
  const mc = await page.textContent('#mcPractice');
  check(
    'demo: My calls shows practice this week',
    /1\s*practice run this week · best\s*\d+\/100/.test(mc) && /Closed questions/.test(mc),
    mc
  );
  await page.click('#mcPractice [data-act=qpgo]');
  await page.waitForSelector('#qpCard');
  check(
    'demo: Practice now opens the practice card',
    /Your last practice runs \(this phone\)/.test(await page.textContent('#qpCard'))
  );
  // the sales track and the CSR track get it too
  for (const r of ['sales', 'csr']) {
    await page
      .evaluate(k => {
        Services.store.set('whcoach_role', k);
        P = typeof seedFor === 'function' ? seedFor(k) : P;
      }, r)
      .catch(() => {});
    await page.evaluate(() => renderCoaching());
    check(`demo: practice card on the ${r} coaching page`, (await page.locator('#qpCard').count()) === 1);
  }
  check('demo: no page errors', errors.length === 0, errors);
  await ctx.close();
}

// ---------- phone, signed in ----------
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => {
    window.__fn = {
      questions: async b =>
        window.__blocked
          ? { data: { ok: true, status: 'blocked' }, error: null }
          : {
              data: {
                ok: true,
                status: 'answered',
                answer: /who/i.test(b.line) ? 'My mom lives with us. She is 82.' : 'It works, I guess.',
                revealed_hidden: /who/i.test(b.line),
                mood: 'warming',
              },
              error: null,
            },
    };
  });
  await page.route('**/js/vendor/supabase.js', r =>
    r.fulfill({ contentType: 'application/javascript', body: fakeField })
  );
  await cfg(page);
  await page.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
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
  await page.click('#tabbar [data-v=coaching]');
  await page.waitForSelector('#qpCard');
  check('signed in: the AI plays the homeowner', /AI plays the homeowner/.test(await page.textContent('#qpCard')));
  await page.click('#qpCard [data-act=qpcard][data-k=F]');
  await page.click('#qpStart');
  await page.waitForSelector('#qpIn');
  await ask(page, 'How did the system hold up this past summer?');
  await ask(page, "Who in the house has the hardest time when it's hot?");
  const calls = (await page.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'fn' && c[1] === 'questions');
  const last = calls[calls.length - 1] && calls[calls.length - 1][2];
  check(
    'signed in: the function gets the card, buyer, line, mood and the turns so far',
    last &&
      last.action === 'practice' &&
      last.card === 'F' &&
      last.buyer === 'driver' &&
      /hardest time/.test(last.line) &&
      last.mood &&
      Array.isArray(last.turns) &&
      last.turns.length === 2,
    last
  );
  check(
    "signed in: the AI's answer shows, marked AI",
    /My mom lives with us/.test(await lastHo(page)) &&
      /Homeowner \(AI\)/.test(await lastHo(page)) &&
      /Hidden fact found/.test(await lastHo(page)),
    await lastHo(page)
  );
  // outside AI off: the scripted homeowner answers instead
  await page.evaluate(() => {
    window.__blocked = true;
  });
  await ask(page, 'What happened with your mom last time?');
  check(
    'signed in: outside AI off -> the scripted homeowner answers',
    /urgent care/.test(await lastHo(page)),
    await lastHo(page)
  );
  await page.click('#qpFinish');
  await page.waitForSelector('#qpScore');
  await page.waitForTimeout(400);
  const w = (await page.evaluate(() => window.__sb.writes)).find(x => x.table === 'practice_runs');
  const r = w && w.rows[0];
  check(
    'signed in: the score is saved to practice_runs',
    r &&
      r.card === 'F' &&
      r.buyer === 'driver' &&
      r.ai === true &&
      r.score === r.must_pts + r.ladder_pts + r.open_pts + r.one_pts + r.curious_pts + r.hidden_pts &&
      r.hidden_pts === 10,
    r
  );
  check(
    'signed in: the saved row has no words, no person and no company',
    r &&
      !('member_id' in r) &&
      !('tenant_id' in r) &&
      Object.entries(r).every(([k, v]) => typeof v !== 'string' || ['card', 'buyer'].includes(k)),
    r
  );
  check(
    'signed in: says the leader can see it',
    /Score saved\. Rosa can see it too/.test(await page.textContent('#qpCard')),
    await page.textContent('#qpCard')
  );
  check('signed in: no page errors', errors.length === 0, errors);
  await ctx.close();
}

// ---------- console ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    const d = h => new Date(Date.now() - h * 3600e3).toISOString();
    window.__rows = {
      practice_runs: [
        {
          card: 'F',
          buyer: 'driver',
          score: 82,
          created_at: d(5),
          n_closed: 1,
          n_leading: 0,
          n_stacked: 0,
          n_trailing_or: 2,
          n_move_on: 0,
          n_telling: 0,
          n_skipped_rung: 0,
        },
        {
          card: 'C',
          buyer: 'disengaged',
          score: 64,
          created_at: d(30),
          n_closed: 2,
          n_leading: 1,
          n_stacked: 0,
          n_trailing_or: 1,
          n_move_on: 1,
          n_telling: 0,
          n_skipped_rung: 0,
        },
      ],
    };
    window.__rpc = {
      interaction_bundle: async () => ({
        data: {
          interaction: { id: 'i1', started_at: d(20), track: 'sales', status: 'completed' },
          employee: { id: 'm-t', name: 'Tech A' },
          field_data: {},
          recordings: [],
          transcript: [],
          consent: [],
          steps: [],
          checklist: [],
          coach: [],
          notes: [],
          insights: [],
          options: [],
          priorities: [],
          scores: [],
        },
        error: null,
      }),
    };
  });
  await page.route('**/js/vendor/supabase.js', r =>
    r.fulfill({ contentType: 'application/javascript', body: fakeCon })
  );
  await cfg(page);
  await page.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(CON);
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    V.view = 'visits';
    openVisit('i1');
  });
  await page.waitForSelector('#recPractice', { timeout: 8000 });
  await page
    .waitForFunction(() => !/Loading/.test(document.querySelector('#recPractice').textContent), null, { timeout: 5000 })
    .catch(() => {});
  const t = await page.textContent('#recPractice');
  check(
    "console: the person's practice on the visit page",
    /2 runs, average 73\/100, best 82\/100/.test(t) &&
      /Trailing "or" ×3/.test(t) &&
      /Closed questions ×3/.test(t) &&
      /Card F · Get to the point/.test(t) &&
      /Card C · Disengaged buyer/.test(t),
    t
  );
  check('console: no page errors', errors.length === 0, errors);
  await page.locator('#recPractice').screenshot({ path: '/tmp/shots/u27-console-practice.png' });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL PASS');
