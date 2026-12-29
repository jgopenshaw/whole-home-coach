// Know your buyer: the buyer-type discovery step and the presentation that adapts to it.
//  - field (demo, sales track): step 2 is "Know your buyer"; Coach reads the demo conversation as a step-by-step buyer from what
//    was said, follows the check answers, ticks the questions it heard, suggests the next question; "Use Coach's read"
//    fills the picks; the options step shows how to present to a step-by-step buyer; the technician template is unchanged
//  - engine: a fast, results-focused answer reads as a get-to-the-point buyer; a buyer-type trigger fires only for its type;
//    fast + mixed starts with Paint the picture; nothing is called before two signals on each read; urgency warns
//  - field (signed in): the read saved for learning holds labels, question ids and counts, never anyone's words
//  - console: the type on the live monitor and in the coach draft request; the visit page card with the AI's second
//    opinion; the builder can add the step to any template; the scoreboard shows what the company's visits teach
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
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

/* ---------------- field app, demo mode, sales track ---------------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('field: ' + e));
  await block(p);
  await p.goto(FIELD);
  await p.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('[data-act=openjob] >> nth=0');
  await p.waitForTimeout(400);
  await p.click('[data-act=start]');
  await p.waitForTimeout(500);
  const titles = await p.evaluate(() => visibleSteps().map(s => s.title));
  check(
    'sales process: "Know your buyer" comes right after the opening',
    titles[0] === 'Warm-up and pre-frame' && titles[1] === 'Know your buyer',
    titles.slice(0, 3)
  );
  check('sales template version 3', await p.evaluate(() => P.version === 3 && P.steps[1].buyer === true));
  await p.evaluate(() => {
    F.auto = true;
  }); // demo lines every 1.7 s
  await p.evaluate(() => {
    const b = document.querySelector('[data-act=demofill]');
    b && b.click();
  });
  await p.click('[data-act=next]');
  await p.waitForTimeout(3500);
  const early = await p.textContent('.bcard');
  check(
    'before two signals on each read, Coach does not call a type',
    /Ask next/.test(early) && !/Coach suggests/.test(early),
    early.slice(0, 300)
  );
  await p.waitForTimeout(25000);
  const card = await p.textContent('.bcard');
  check(
    'Coach reads the demo homeowner as a step-by-step buyer (measured, people), from what she said',
    /Coach suggests\s*Step by step/.test(card) && /Measured/.test(card) && /People/.test(card),
    card.slice(0, 500)
  );
  check(
    'the check answers beat the read and are shown',
    /They asked for: How I got there first · All of it/.test(card)
  );
  check(
    'questions heard in the conversation are ticked, in the order asked',
    await p.evaluate(
      () =>
        ['k_bq1', 'k_bq2', 'k_bq3', 'k_bq4', 'k_bq5', 'k_bc1'].every(k => F.data[k] === 'done') &&
        F.bqOrder.join() === 'q1,q2,q3,q4,q5'
    )
  );
  check(
    'Coach never reads job, age, gender or the house (said on the card)',
    /never job, age, gender or the house/.test(card)
  );
  await p.screenshot({ path: '/tmp/shots/buyer-read.png' });
  await p.click('[data-act=buyeruse]');
  await p.waitForTimeout(300);
  const picks = await p.evaluate(() => ({
    s: F.data.f_bstyle,
    o: F.data.f_border,
    d: F.data.f_bdetail,
    p: F.data.f_bpace,
    f: F.data.f_bfocus,
  }));
  check(
    '"Use Coach\'s read" fills the picks; the tech can still change them',
    picks.s === 'Step by step' &&
      picks.o === 'How I got there first' &&
      picks.d === 'All of it' &&
      picks.p === 'Measured' &&
      picks.f === 'People',
    picks
  );
  // plain labels: two-line buttons for the four types, no outside names, and older saved steps show today's labels
  const pickUi = await p.evaluate(() => {
    const hp = document.querySelector('.hintpick');
    const btns = hp
      ? [...hp.querySelectorAll('button')].map(
          b => b.querySelector('b').textContent + ' ' + b.querySelector('small').textContent
        )
      : [];
    const on = hp && hp.querySelector('button.on');
    return { btns, on: on ? on.textContent : '', body: document.body.innerText };
  });
  check(
    'the four types are two-line buttons with how they decide underneath',
    pickUi.btns.join('|') ===
      'Get to the point Fast · results|Paint the picture Fast · people|Step by step Measured · people|Show the work Measured · results' &&
      /Step by step/.test(pickUi.on) &&
      /How they decide/.test(pickUi.body) &&
      /Backup/.test(pickUi.body),
    { btns: pickUi.btns, on: pickUi.on, title: /How they decide/.test(pickUi.body), backup: /Backup/.test(pickUi.body) }
  );
  check('no outside personality-system names on the step', !/Driver|Socializer|Relater|Analytical/.test(pickUi.body));
  const older = await p.evaluate(() => {
    const s = curStep();
    const saved = s.fields.map(f => ({ ...f }));
    const keep = { st: F.data.f_bstyle, bk: F.data.f_bbackup };
    s.fields.forEach(f => {
      if (f.id === 'f_bstyle')
        Object.assign(f, {
          label: 'Buyer type (lead style)',
          options: ['Driver', 'Socializer', 'Relater', 'Analytical', 'Ready buyer', 'Disengaged buyer'],
          hints: undefined,
        });
      if (f.id === 'f_bbackup')
        Object.assign(f, { label: 'Backup style', options: ['Driver', 'Socializer', 'Relater', 'Analytical', 'None'] });
    });
    F.data.f_bstyle = 'Relater';
    F.data.f_bbackup = 'Socializer';
    renderField();
    const hp = document.querySelector('.hintpick');
    const out = {
      text: document.body.innerText,
      on: [...document.querySelectorAll('[data-fid=f_bstyle].on, [data-fid=f_bbackup].on')].map(b => b.dataset.o),
      data: [F.data.f_bstyle, F.data.f_bbackup],
      hints: hp ? hp.querySelectorAll('button').length : 0,
    };
    s.fields = saved;
    F.data.f_bstyle = keep.st;
    F.data.f_bbackup = keep.bk;
    renderField();
    return out;
  });
  check(
    "a step and a visit saved before the plain labels show today's titles, types and picks",
    !/Driver|Socializer|Relater|Analytical|lead style/.test(older.text) &&
      older.hints === 4 &&
      older.on.join() === 'Step by step,Paint the picture' &&
      older.data.join() === 'Step by step,Paint the picture',
    older
  );
  check(
    'the type is required before moving on',
    await p.evaluate(() => {
      const v = F.data.f_bstyle;
      delete F.data.f_bstyle;
      const m = stepStatus(curStep()).missing;
      F.data.f_bstyle = v;
      return m >= 1 && stepStatus(curStep()).missing === 0;
    })
  );
  // to the options step without filling the picks again
  for (let i = 0; i < 30; i++) {
    const k = await p.evaluate(() => curStep().key);
    if (k === 'options') break;
    await p.evaluate(() => {
      const s = curStep();
      if (!BUYER.isStep(s)) demoFill(s);
      F.idx++;
      renderField();
    });
  }
  await p.waitForTimeout(500);
  const plan = await p.textContent('.bcard');
  check(
    'options step: how to present to this Step by step',
    /How to present: Step by step/.test(plan) &&
      /What each person told you/.test(plan) &&
      /One at a time, compared gently/.test(plan) &&
      /Pressure for a quick yes/.test(plan),
    plan.slice(0, 400)
  );
  check(
    'the recommendation, price and disclosures never change (said where they present)',
    /recommendation, price and disclosures stay the same/.test(plan)
  );
  check('an opener for this home, in the Step by step way', /Try:.*one step at a time/.test(plan));
  await p.screenshot({ path: '/tmp/shots/buyer-plan.png' });
  // the technician template is unchanged
  const tech = await p.evaluate(() => seed().steps.some(s => BUYER.isStep(s)));
  check('technician tune-up template unchanged (the builder can add the step)', tech === false);
  // engine checks on the page (the same file the console and server rules use)
  const eng = await p.evaluate(() => {
    const L = (sp, text) => ({ sp, text, at: '0:01' });
    const driver = BUYER.read([
      L('R', "What's going on with the system, and why look at it now?"),
      L('H', 'It quit. How soon can you fix it? What does it cost?'),
      L('R', 'Think of your last big purchase. How did you decide?'),
      L('H', 'Bought it the same day. Bottom line, just tell me the price.'),
    ]).main;
    const fastMixed = BUYER.read([
      L('R', 'Why now?'),
      L('H', 'The price and my son. Quick.'),
      L('R', 'Last purchase?'),
      L('H', 'Quick, a good price for the family.'),
      L('R', 'Who decides?'),
      L('H', 'Me, quickly, for my wife and the bill.'),
    ]).main;
    const thin = BUYER.read([L('R', 'Why now?'), L('H', 'Hot upstairs.')]).main;
    const urgent = BUYER.read([
      L('R', 'What happened?'),
      L('H', 'It broke.'),
      L('R', 'When?'),
      L('H', 'Last night, no air.'),
      L('R', 'Anyone at risk?'),
      L('H', 'The baby, yes.'),
    ]).main;
    const proc = { steps: [{ id: 'o', title: 'Options', triggers: BUYER.styleTriggers().opts }] };
    const tx = [
      { sp: 'R', text: 'The ballpark is about twelve thousand, trust me.', at: '0:30', step: 'Options', si: 'o' },
    ];
    const fires = st =>
      evalTriggers(proc, { tx, data: { f_bstyle: st }, screen: 'step', idx: 0, order: ['o'] }).map(f => f.t.id);
    return {
      driver: driver.style && driver.style.name,
      fastMixed: fastMixed.style && fastMixed.style.name,
      fmFocus: fastMixed.focus.pick,
      thin: thin.style,
      urgentWarn: urgent.warn.map(w => w.key),
      anal: fires('Show the work'),
      rel: fires('Step by step'),
      none: fires(undefined),
    };
  });
  check('a fast, results-focused homeowner reads as a get-to-the-point buyer', eng.driver === 'Get to the point', eng);
  check(
    'fast and mixed focus starts with Paint the picture',
    eng.fastMixed === 'Paint the picture' && eng.fmFocus === 'mixed',
    eng
  );
  check('one short answer is not enough to call a type', eng.thin === null, eng);
  check(
    'short answers during a breakdown warn: stress, not a get-to-the-point buyer',
    eng.urgentWarn.includes('urgency'),
    eng
  );
  check(
    'a buyer-type trigger fires only for that type',
    eng.anal.includes('t_s_anal_round') && !eng.rel.includes('t_s_anal_round') && !eng.none.length,
    eng
  );
  await ctx.close();
}

/* ---------------- field app, signed in: what is saved for learning ---------------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('field-signed-in: ' + e));
  await block(p);
  await signedIn(p, fakeField);
  await p.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    window.__rpc = {
      buyer_learning: async () => ({
        data: {
          visits: 40,
          questions: {
            q2: { asked: 40, decisive: 2 },
            q3: { asked: 40, decisive: 22 },
            q4: { asked: 40, decisive: 12 },
            q5: { asked: 40, decisive: 1 },
          },
        },
        error: null,
      }),
    };
  });
  await p.goto(FIELD);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn, null, { timeout: 8000 });
  await p.waitForTimeout(600);
  const saved = await p.evaluate(async () => {
    await BUYERUI.loadStats();
    useProcess(salesSeed());
    F = freshVisit({ id: 'J-77', home: 'Job 77', track: 'sales', real: true });
    F.consent = 'yes';
    F.screen = 'step';
    F.idx = 1;
    F.iid = Backend.uuid();
    F.tx = [
      { sp: 'R', text: "What's going on with the system, and why look at it now?", at: '0:10' },
      {
        sp: 'H',
        text: 'Karen here. First it got warm, then our daughter Emma could not sleep, and after that we moved the office downstairs. We want everyone comfortable at 4120 E Example Rd.',
        at: '0:20',
      },
      { sp: 'R', text: 'Think of your last big purchase for the house. How did you decide?', at: '0:40' },
      { sp: 'H', text: 'We talk it over together and took our time.', at: '0:50' },
    ];
    V.view = 'visit';
    renderField();
    BUYERUI.use();
    VS.capture();
    await Backend.flush();
    await new Promise(r => setTimeout(r, 600));
    const w = window.__sb.writes.filter(x => x.table === 'buyer_reads').flatMap(x => x.rows);
    const order = [...document.querySelectorAll('[data-act=task]')]
      .map(b => b.dataset.fid)
      .filter(f => /^k_bq/.test(f));
    return { w, order };
  });
  const row = saved.w[saved.w.length - 1] || {};
  check(
    'the read is saved for learning (one row per visit)',
    saved.w.length >= 1 &&
      row.confirmed_style === 'relater' &&
      row.suggested_style === 'relater' &&
      row.pace === 'measured' &&
      row.focus === 'people',
    row
  );
  check(
    'learning rows hold labels, question ids and counts only: no words, names or address',
    !/karen|emma|example|daughter|office|comfortable|4120/i.test(JSON.stringify(saved.w)) &&
      Object.keys(row).every(k =>
        [
          'interaction_id',
          'suggested_style',
          'confirmed_style',
          'backup_style',
          'confidence',
          'pace',
          'focus',
          'delivery_first',
          'detail',
          'question_order',
          'decisive_q',
          'signals',
          'people',
        ].includes(k)
      ),
    row
  );
  check(
    "the questions show in the company's learned order (Q1 first, then what settles the read most)",
    saved.order.join() === 'k_bq1,k_bq3,k_bq4,k_bq2,k_bq5',
    saved.order
  );
  await ctx.close();
}

/* ---------------- console ---------------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('console: ' + e));
  const v = { v: 1, model: 'claude-haiku-5-5' };
  const IID = '5d0c6c0e-1111-4222-8333-944455556666';
  const bundle = {
    interaction: { id: IID, started_at: new Date().toISOString(), track: 'sales', status: 'completed' },
    employee: { id: 'm-t', name: 'Tech A' },
    field_data: { job: { home: 'Job 48213' } },
    recordings: [],
    transcript: [],
    consent: [],
    coach: [],
    notes: [],
    options: [],
    steps: [],
    priorities: [],
    scores: [],
    checklist: [
      { item_id: 'k_bq1', label: 'Ask Q1', value: 'done' },
      { item_id: 'k_bq3', label: 'Ask Q3', value: 'done' },
      { item_id: 'f_bstyle', label: 'Buyer type', value: 'Step by step' },
      { item_id: 'f_bbackup', label: 'Backup', value: 'Show the work' },
      { item_id: 'f_border', label: 'They want', value: 'How I got there first' },
    ],
    insights: [
      {
        kind: 'buyer_read',
        source: 'ai',
        payload: {
          ...v,
          pace: 'measured',
          focus: 'people',
          style: 'Step by step',
          readiness: 'none',
          backup: 'Show the work',
          evidence: [{ text: 'We need to talk first.', at: '4:10' }],
          recorded: 'Step by step',
          delivery_matched: false,
          note: 'Fits. Slow down on the options and check in with both of them.',
        },
      },
    ],
  };
  await signedIn(p, fakeCon);
  await p.route(/emqx|hivemq|supabase\.co\/realtime|fonts\.g/, r => r.abort());
  await p.addInitScript(
    ([b, iid]) => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      localStorage.setItem('fake_role', 'manager');
      window.__rows = {
        buyer_reads: [
          {
            interaction_id: iid,
            suggested_style: 'relater',
            confirmed_style: 'relater',
            confidence: 88,
            question_order: ['q1', 'q3'],
            decisive_q: 'q3',
            people: 2,
          },
        ],
      };
      window.__rpc = {
        interaction_bundle: async () => ({ data: b, error: null }),
        pilot_scoreboard: async () => ({
          data: { timezone: 'America/Phoenix', pilot_start: null, baseline: {}, weeks: [], pilot_total: {} },
          error: null,
        }),
        buyer_learning: async () => ({
          data: {
            days: 365,
            visits: 46,
            questions: {
              q1: { asked: 46, decisive: 9 },
              q2: { asked: 40, decisive: 3 },
              q3: { asked: 44, decisive: 20 },
              q4: { asked: 42, decisive: 12 },
              q5: { asked: 38, decisive: 2 },
            },
            styles: {
              relater: { n: 20, sold: 11, kept: 17 },
              driver: { n: 14, sold: 5, kept: 9 },
              analytical: { n: 12, sold: 7, kept: 10 },
            },
            delivery: {
              relater: { how: { n: 12, sold: 8 }, rec: { n: 8, sold: 3 } },
              analytical: { how: { n: 11, sold: 7 }, rec: { n: 10, sold: 3 } },
            },
          },
          error: null,
        }),
      };
      window.__fn = {
        copilot: async body => ({
          data: {
            ok: true,
            status: 'drafted',
            id: 'd1',
            draft: 'Slow down.',
            topic: 'discount',
            confidence: 80,
            check_first: false,
            reason: 'x',
          },
          error: null,
        }),
      };
    },
    [bundle, IID]
  );
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.evaluate(iid => {
    V.view = 'visits';
    openVisit(iid);
  }, IID);
  await p.waitForSelector('#buyerCard', { timeout: 8000 });
  await p.waitForTimeout(600);
  const c = await p.textContent('#buyerCard');
  check(
    'visit page: the type recorded, the backup and what they asked for',
    /Step by step · backup Show the work/.test(c) && /They asked for: How I got there first/.test(c),
    c
  );
  check(
    "visit page: Coach's suggestion, kept; the questions in order and the one that settled the read",
    /Coach suggested Step by step \(88% sure\) · kept/.test(c) &&
      /Q1 → Q3\s*settled the read/.test(c) &&
      /2 people in the room/.test(c),
    c
  );
  check(
    "visit page: the AI's second opinion, whether the presentation fit, and the evidence",
    /Presentation did not fit the buyer/.test(c) &&
      /Slow down on the options/.test(c) &&
      /"We need to talk first." 4:10/.test(c),
    c
  );
  check(
    'visit page: how to present to them',
    /Open with: What each person told you/.test(c) && /One at a time, compared gently/.test(c),
    c
  );
  await p.locator('#buyerCard').screenshot({ path: '/tmp/shots/buyer-visit.png' });
  // live monitor: the type on the visit, and it goes with the coach draft request
  await p.evaluate(() => {
    REMOTE.p1 = {
      seen: Date.now(),
      s: {
        v: 1,
        iid: 'x',
        tech: 'Tech A',
        job: { home: 'Job 1' },
        screen: 'step',
        t0: Date.now(),
        idx: 4,
        of: 8,
        stepLabel: 'Present options',
        steps: [],
        tx: [],
        miss: [],
        coach: [{ from: 'me', text: 'Can I take 10% off?', t: Date.now() }],
        waiting: true,
        proc: { track: 'sales' },
        data: { f_bstyle: 'Show the work', f_border: 'Recommendation first' },
      },
    };
    V.view = 'monitor';
    V.mon = null;
    renderMonitor();
  });
  await p.waitForTimeout(800);
  // the overview's Needs you card shows the type before the leader opens the visit
  const over = await p.textContent('#app');
  check(
    'live monitor overview: the buyer type on the Needs you card',
    /Buyer: Show the work · recommendation first/.test(over),
    over.slice(0, 300)
  );
  await p.evaluate(() => {
    V.mon = 'r:p1';
    renderMonitor();
  });
  await p.waitForTimeout(1500);
  const mon = await p.textContent('#app');
  check(
    'live monitor: the buyer type on the visit',
    /Buyer: Show the work · recommendation first/.test(mon),
    mon.slice(0, 300)
  );
  const call = await p.evaluate(() =>
    window.__sb.calls
      .filter(x => x[0] === 'fn' && x[1] === 'copilot')
      .map(x => x[2])
      .pop()
  );
  check(
    "coach draft request carries the tech's picks only",
    call &&
      call.buyer &&
      call.buyer.f_bstyle === 'Show the work' &&
      call.buyer.f_border === 'Recommendation first' &&
      Object.keys(call.buyer).length === 4,
    call && call.buyer
  );
  // scoreboard: what the company's own visits teach
  await p.evaluate(() => {
    V.view = 'scoreboard';
    SB.tab = 'results';
    renderScoreboard();
  });
  await p.waitForSelector('#buyerLearn table', { timeout: 8000 });
  const L = await p.textContent('#buyerLearn');
  check(
    'scoreboard: close rate and Coach kept, per buyer type',
    /Step by step\s*20\s*55%\s*85%/.test(L) && /Show the work\s*12\s*58%/.test(L),
    L.slice(0, 500)
  );
  check(
    'scoreboard: which way of presenting closes best per type, with enough visits',
    /Recommendation first 30% · how you got there first 64%/.test(L) && /Needs 10 visits each way/.test(L),
    L.slice(0, 600)
  );
  check(
    'scoreboard: the learned question order',
    /Q1.*Q3.*Q4/.test(L) && /Learned from your visits/.test(L) && /no customer words/.test(L),
    L.slice(-400)
  );
  await p.locator('#buyerLearn').screenshot({ path: '/tmp/shots/buyer-learning.png' });
  await ctx.close();
}
/* ---------------- console builder (demo) ---------------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('builder: ' + e));
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(CON);
  await p.waitForTimeout(1200);
  await p.click('#tab-builder');
  await p.waitForTimeout(800);
  const has = await p.evaluate(() => B.steps.some(s => BUYER.isStep(s)));
  check(
    'builder: a technician template has no buyer step yet, and offers to add one',
    !has && (await p.locator('[data-act=addbuyer]').count()) === 1
  );
  await p.click('[data-act=addbuyer]');
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => ({ at: B.steps.findIndex(s => BUYER.isStep(s)), sel: V.sel }));
  check(
    'builder: "+ Know your buyer" adds the step after the first one and opens it',
    after.at === 1 && after.sel === 'ss_buyer' && (await p.locator('[data-act=addbuyer]').count()) === 0,
    after
  );
  check(
    'builder: the step explains what Coach does with it',
    /Know your buyer step/.test(await p.textContent('.editor'))
  );
  await ctx.close();
}
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
