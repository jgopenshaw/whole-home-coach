// Upgrade 31: the leader console and the Question Engine.
//  - Settings > Question library: hide built-in questions, add the company's own (checked against the six rules as typed),
//    save (demo: this browser; signed in: set_question_library); the library loads at sign-in; only managers and admins edit
//  - Live monitor > Ask this next: quick picks (their last words, must-asks not asked yet), a typed question must pass the
//    six rules, and it goes to the phone as {type:'qe_ask'}
//  - The phone: a leader's question becomes the next question, marked "From <leader>"; a stale one is dropped
//  - Visit page: a Questions card with their words, the rehash opener, and the questions asked replayed through the engine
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

/* ---------- 1. demo console: the library editor ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'questions';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForSelector('#qlCard');
  check(
    'library: the card lists the frame questions, all in use',
    /Question library/.test(await p.textContent('#qlCard')) &&
      (await p.locator('#qlList .ql-row').count()) >= 8 &&
      /0 hidden · 0 yours/.test(await p.textContent('#qlCount'))
  );
  const first = await p.evaluate(() => Questions.QE_LIBRARY.find(q => q.stage === 'frame').id);
  await p.click(`#qlList [data-act=qlhide][data-id="${first}"]`);
  check(
    'library: hide a built-in question',
    (await p.locator(`#qlList .ql-row.off[data-id="${first}"]`).count()) === 1 &&
      /1 hidden/.test(await p.textContent('#qlCount'))
  );
  await p.fill('#qlText', 'Are you happy with your system?');
  check(
    'library: a closed or leading question cannot be added',
    (await p.isDisabled('#qlAddBtn')) && !/Passes/.test(await p.textContent('#qlCheck')),
    await p.textContent('#qlCheck')
  );
  await p.fill('#qlText', 'What brought you to call us this week?');
  check(
    'library: a good question passes the six rules',
    !(await p.isDisabled('#qlAddBtn')) && /Passes the six rules/.test(await p.textContent('#qlCheck'))
  );
  await p.selectOption('#qlTrk', 'sales');
  await p.check('.qlFit[value=driver]');
  await p.click('#qlAddBtn');
  check(
    'library: the question is listed as yours',
    /What brought you to call us this week\?\s*Yours/.test(await p.textContent('#qlList')) &&
      /1 yours/.test(await p.textContent('#qlCount'))
  );
  await p.click('[data-act=qlsave]');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('whcoach_qlib')));
  check(
    'library (demo): saved in this browser and in use',
    saved.hidden[0] === first &&
      saved.added[0].text === 'What brought you to call us this week?' &&
      saved.added[0].fit[0] === 'driver' &&
      (await p.evaluate(
        id => !Questions.library().some(q => q.id === id) && Questions.library().some(q => q.company),
        first
      )),
    saved
  );
  await p
    .locator('#qlCard')
    .screenshot({ path: '/tmp/shots/u31-library.png' })
    .catch(() => {});
  // the live monitor: Ask this next
  await p.evaluate(() => {
    window.__sent = [];
    Relay.sendReliable = async (t, o) => {
      window.__sent.push([t, o]);
      return true;
    };
    REMOTE['t9'] = {
      seen: Date.now(),
      s: {
        v: 1,
        tech: 'Jordan P.',
        job: { home: 'Job 12' },
        screen: 'step',
        t0: Date.now() - 600000,
        idx: 2,
        of: 9,
        stepLabel: 'Deep discovery',
        steps: [],
        tx: [],
        coach: [],
        miss: [],
        qe: {
          q: 'How does that affect your mom?',
          rung: 'effect',
          why: 'They named someone',
          wait: false,
          buyer: 'relater',
          quiet: false,
          track: 'sales',
          stage: 'uncover',
          must: [
            { k: 'system', asked: true, rung: 'effect' },
            { k: 'comfort', asked: true },
            { k: 'dust', asked: false },
            { k: 'bills', asked: false },
            { k: 'household', asked: true },
          ],
          flags: {},
          quotes: ['like an oven by five'],
          priority: null,
          contract: null,
        },
      },
    };
    V.view = 'monitor';
    V.mon = 'r:t9';
    renderMonitor();
  });
  await p.waitForSelector('#qeAsk', { timeout: 5000 }).catch(() => {});
  const picks = await p.$$eval('#qeAsk .picks button', b => b.map(x => x.textContent));
  check(
    'monitor: picks dig into their last words and the must-asks not asked yet',
    picks[0] === 'When you say "like an oven by five", what does that look like?' &&
      picks.some(x => /dust/i.test(x)) &&
      picks.length <= 3,
    picks
  );
  await p.fill('#qeAskIn', "Don't you think it's time to replace it?");
  check(
    'monitor: a leading question cannot be sent',
    await p.isDisabled('#qeAskBtn'),
    await p.textContent('#qeAskChk')
  );
  await p.fill('#qeAskIn', 'Who else feels the heat in that room?');
  check('monitor: a good question can be sent', !(await p.isDisabled('#qeAskBtn')));
  await p.click('#qeAskBtn');
  const sent = await p.evaluate(() => window.__sent);
  check(
    'monitor: it goes to the phone as Ask this next',
    sent.length === 1 &&
      sent[0][0] === 'tech/t9/inbox' &&
      sent[0][1].type === 'qe_ask' &&
      sent[0][1].text === 'Who else feels the heat in that room?',
    sent
  );
  check(
    'monitor: shown as sent by you until the phone answers',
    /Sent by you\s*Who else feels the heat in that room\?/.test(await p.textContent('#qeMon')),
    await p.textContent('#qeMon')
  );
  await p.click('#qeAsk .picks button >> nth=0');
  check(
    'monitor: one tap sends a pick',
    (await p.evaluate(() => window.__sent.length)) === 2 &&
      (await p.evaluate(() => window.__sent[1][1].text)) === picks[0]
  );
  await p
    .locator('#qeMon')
    .screenshot({ path: '/tmp/shots/u31-ask.png' })
    .catch(() => {});
  check('demo console: no page errors', !errors.length, errors);
  await ctx.close();
}

/* ---------- 2. signed in: load at sign-in, save to the database, the visit page ---------- */
const IID = '5d0c6c0e-1111-4222-8333-944455556666';
const lib = {
  hidden: ['frame.general.-.s1'],
  added: [
    {
      id: 'co.1',
      stage: 'frame',
      topic: 'general',
      rung: null,
      track: 'sales',
      text: 'What brought you to call us this week?',
      fit: [],
    },
  ],
};
const bundle = {
  interaction: { id: IID, started_at: '2026-07-14T20:00:00Z', track: 'sales', status: 'completed' },
  employee: { id: 'm-t', name: 'Tech A' },
  field_data: {
    job: { home: 'Job 7' },
    qe: {
      v: 1,
      priority: 'My mom being okay in the heat',
      contract: 'agreed',
      buyer: 'relater',
      pains: [{ topic: 'comfort', quote: 'like an oven by five', person: 'your mom' }],
    },
  },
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
    { start_ms: 1000, speaker: 'employee', text: 'What had you reach out to us?' },
    { start_ms: 5000, speaker: 'customer', text: "My mom's room is like an oven by five o'clock." },
    { start_ms: 9000, speaker: 'employee', text: 'Is it bad or is it okay?' },
    { start_ms: 12000, speaker: 'customer', text: 'It is bad.' },
    { start_ms: 15000, speaker: 'employee', text: 'What does a hot afternoon look like for your mom?' },
    { start_ms: 20000, speaker: 'customer', text: "She goes to her sister's." },
  ],
};
for (const role of ['manager', 'lead']) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await signedIn(p, fakeCon);
  await p.addInitScript(
    ([lib, b, role]) => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      localStorage.setItem('fake_role', role);
      window.__rows = { tenants: [{ id: 't1', name: 'Pilot Co', states: ['AZ'], question_library: lib }] };
      window.__rpc = {
        set_question_library: async a => ({ data: Object.assign({}, a.p_lib, { updated_at: 'now' }), error: null }),
        interaction_bundle: async () => ({ data: b, error: null }),
      };
    },
    [lib, bundle, role]
  );
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.waitForTimeout(500);
  check(
    role + ': the company library is in use from sign-in',
    await p.evaluate(
      () =>
        Questions.library().some(q => q.id === 'co.1') && !Questions.library().some(q => q.id === 'frame.general.-.s1')
    )
  );
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'questions';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForSelector('#qlCard');
  if (role === 'manager') {
    await p.click('#qlList [data-act=qldel][data-id="co.1"]');
    await p.click('[data-act=qlsave]');
    await p.waitForTimeout(200);
    const call = await p.evaluate(() => window.__sb.calls.filter(c => c[0] === 'set_question_library').pop());
    check(
      'manager: saving calls set_question_library with the library',
      call &&
        call[1].p_lib.added.length === 0 &&
        call[1].p_lib.hidden[0] === 'frame.general.-.s1' &&
        /Saved/.test(await p.textContent('#qlMsg')),
      call
    );
    await p.evaluate(iid => {
      V.view = 'visits';
      openVisit(iid);
    }, IID);
    await p.waitForSelector('#visitQe', { timeout: 8000 }).catch(() => {});
    const c = await p.textContent('#visitQe').catch(() => '');
    check(
      'visit page: their words, the agreement and the rehash opener',
      /#1 priority\s*“My mom being okay in the heat”/.test(c) &&
        /like an oven by five/.test(c) &&
        /their mom/.test(c) &&
        /Upfront agreement: agreed/.test(c) &&
        /When we met, you said "My mom being okay in the heat"\. Is that still going on\?/.test(c),
      c
    );
    check(
      'visit page: the discovery score: open questions and habits (upgrade 32)',
      /2 of 3 questions were open/.test(c) && /Habits/.test(c) && /closed ×1|trailing/.test(c),
      c
    );
    await p
      .locator('#visitQe')
      .screenshot({ path: '/tmp/shots/u31-visit.png' })
      .catch(() => {});
  } else {
    check(
      'lead: sees the library, cannot change it',
      (await p.locator('#qlCard [data-act=qlhide]').count()) === 0 &&
        (await p.locator('#qlText').count()) === 0 &&
        /Only managers and admins/.test(await p.textContent('#qlCard'))
    );
  }
  check(role + ': no page errors', !errors.length, errors);
  await ctx.close();
}

/* ---------- 3. the phone: a leader's question ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(FIELD);
  await p.waitForTimeout(600);
  await p.evaluate(() => {
    window.playStep = () => {};
    useProcess(salesSeed());
    F = freshVisit({ id: 'J-1', home: 'Job 1', track: 'sales' });
    F.screen = 'step';
    F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
    V.view = 'visit';
    render();
  });
  await p.evaluate(() =>
    LIVE.inbox({ type: 'qe_ask', text: 'Who else feels the heat in that room?', _at: Date.now() })
  );
  await p.waitForTimeout(100);
  check(
    "phone: the leader's question is the next question, marked From",
    (await p.textContent('#qeQ').catch(() => '')).trim() === 'Who else feels the heat in that room?' &&
      /From /.test(await p.textContent('#qeLead').catch(() => ''))
  );
  check(
    'phone: the snapshot tells the monitor it came from the leader',
    await p.evaluate(() => QEUI.snap().lead === true)
  );
  await p.evaluate(() => {
    F.tx.push({ at: clock(), sp: 'R', text: 'Who else feels the heat in that room?', si: curStep().id, o: {} });
    F.tx.push({ at: clock(), sp: 'H', text: 'My daughter does, she sleeps in there.', si: curStep().id, o: {} });
    refresh();
  });
  check(
    'phone: once asked and answered, the coach moves on',
    (await p.textContent('#qeQ').catch(() => '')).trim() !== 'Who else feels the heat in that room?' &&
      !(await p.locator('#qeLead').count())
  );
  await p.evaluate(() => LIVE.inbox({ type: 'qe_ask', text: 'What changed this week?', _at: Date.now() - 10 * 60e3 }));
  check(
    'phone: a question that arrives over 5 minutes late is dropped',
    (await p.textContent('#qeQ').catch(() => '')).trim() !== 'What changed this week?'
  );
  await p
    .locator('#qeCard')
    .screenshot({ path: '/tmp/shots/u31-phone.png' })
    .catch(() => {});
  check('phone: no page errors', !errors.length, errors);
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL CONSOLE QUESTIONS CHECKS PASSED');
