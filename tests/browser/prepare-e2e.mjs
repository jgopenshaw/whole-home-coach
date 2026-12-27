// The Prepare step of The Expert in the Room, 0.45.0 (js/prepare.js).
//  - demo: the sample review, one tap picks a question and reaches the finish line, the reminder under the Next question
//    card (heard or tapped), the next Prepare step, "Write my own" with its tip, other templates unchanged
//  - signed in: the rep's own weak questions, a missed opening, the empty cases, no signal, and another person's review
//  - console: "Prepared for this visit"
//  SHOTS=<folder> also saves the screenshots used in the pull request.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/',
  SHOTS = process.env.SHOTS || '';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 700);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const PHONE = { width: 390, height: 844 },
  IPAD = { width: 820, height: 1180 };
const BILLS = 'How do you feel about your summer power bills?';

async function newPage(viewport, label) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${label}: ${e}`));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g|supabase\.co\/realtime/, r => r.abort());
  return p;
}
async function signedIn(p, file) {
  const fake = readFileSync(new URL(file, import.meta.url), 'utf8');
  await p.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await p.route('**/js/config.js', async r => {
    const res = await r.fetch();
    const b = (await res.text())
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ response: res, body: b });
  });
  await p.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
}
/** What a test does on a phone or iPad page. */
function tools(p, viewport, label) {
  const refresh = () => p.waitForTimeout(60);
  return {
    /** Open a step of the Expert template. fresh: a new visit. */
    open: async (id, fresh, iid) => {
      await p.evaluate(
        ([id, fresh, iid]) => {
          playStep = () => {}; // no demo conversation: the test says every line
          F.timers.forEach(clearTimeout);
          if (fresh) F = Object.assign(freshVisit(F.job || JOBS[0] || { id: '7', home: 'Job 7' }), { t0: Date.now() });
          P = expertSeed();
          if (iid) F.iid = iid;
          F.screen = 'step';
          F.consent = 'yes';
          F.idx = visibleSteps().findIndex(s => s.id === id);
          V.view = 'visit';
          render();
        },
        [id, !!fresh, iid || null]
      );
      await refresh();
    },
    say: (sp, text) =>
      p.evaluate(
        ([sp, text]) => {
          F.tx.push({ sp, text, at: clock(), si: curStep().id });
          window.refresh();
        },
        [sp, text]
      ),
    tap: sel => p.evaluate(sel => document.querySelector(sel).click(), sel),
    text: sel => p.evaluate(sel => (document.querySelector(sel) || {}).innerText || '', sel),
    count: sel => p.locator(sel).count(),
    data: () => p.evaluate(() => JSON.parse(JSON.stringify(F.data))),
    /** Every button in the card and the bottom bar is inside the screen and tall enough. */
    fits: () =>
      p.evaluate(() =>
        [...document.querySelectorAll('.ph-foot button, .prep button, .prep-strip')]
          .map(b => [b.innerText, b.getBoundingClientRect()])
          .filter(([, r]) => r.left < 0 || r.right > innerWidth || r.height < 52)
          .map(([t]) => t)
      ),
    shot: async (name, from, to) => {
      if (!SHOTS) return;
      await p.setViewportSize({ width: viewport.width, height: 5200 });
      const clip = await p.evaluate(
        ([from, to]) => {
          const a = document.querySelector(from).getBoundingClientRect(),
            b = document.querySelector(to || from).getBoundingClientRect();
          return { x: 0, y: Math.max(0, a.y - 14), width: innerWidth, height: b.bottom - a.y + 28 };
        },
        [from, to]
      );
      await p.screenshot({ path: `${SHOTS}/${label}-${name}.png`, clip });
      await p.setViewportSize(viewport);
    },
    screen: name => (SHOTS ? p.screenshot({ path: `${SHOTS}/${label}-${name}.png` }) : null),
  };
}

let record;
/* ---------- 1. demo ---------- */
for (const [label, viewport] of [
  ['phone', PHONE],
  ['ipad', IPAD],
]) {
  const p = await newPage(viewport, label);
  await p.goto(FIELD);
  await p.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p.reload();
  await p.waitForTimeout(800);
  const { open, say, tap, text, count, data, fits, shot, screen } = tools(p, viewport, label);
  await tap('[data-act=openjob]');
  await tap('[data-act=start]');
  await p.waitForTimeout(300);
  check(`${label}: another template has no Prepare card`, !(await count('.prep')) && !(await count('.prep-head')));

  await open('x_prepare', true);
  let t = await text('#prepCard');
  check(
    `${label}: two weak questions, why, and a better one each, marked as a sample`,
    [
      'Sample',
      'Pick one.',
      '“Are you happy with your power bills?”',
      'Leading.',
      `“${BILLS}”`,
      '“Do you have a lot of dust?”',
      'Closed.',
      '“How much dust do you notice building up between cleanings?”',
    ].every(x => t.includes(x)),
    t
  );
  check(
    `${label}: the time reads right, and the card takes the place of its two fields`,
    /Before you arrive/.test(await text('.goal')) &&
      !/About Before/.test(await text('.goal')) &&
      !(await count('#fv-e_better_q')) &&
      !(await count('[data-fid=e_recap]')) &&
      (await count('[data-fid=e_lead]')) === 1,
    await text('.goal')
  );
  check(`${label}: every button is on the screen and easy to tap`, !(await fits()).length, await fits());
  const side = await p.evaluate(() => {
    const [a, b] = [...document.querySelectorAll('.prep-list > li')].map(x => x.getBoundingClientRect());
    return a.top === b.top;
  });
  check(
    `${label}: the two questions are ${label === 'ipad' ? 'side by side' : 'stacked'}`,
    side === (label === 'ipad')
  );
  await screen('prepare');
  await shot('review', '.goal', '#prepCard');

  // practicing the line on this step is not asking it
  await tap('[data-act=prepuse]');
  await say('R', BILLS);
  let d = await data();
  check(
    `${label}: one tap picks it and ticks the review`,
    d.e_better_q === BILLS && d.e_recap === 'done' && /shows it again in Discovery/.test(await text('#prepCard')),
    [d, await text('#prepCard')]
  );
  check(`${label}: the finish line waits for lead, home and incentives`, !(await count('.finishline.met')));
  for (const f of ['e_lead', 'e_home', 'e_incent']) await tap(`[data-fid=${f}]`);
  check(`${label}: then it is reached`, (await count('.finishline.met')) === 1);
  await shot('chosen', '.finishline', '[data-fid=e_confirm]');
  await tap('[data-act=prepchange]');
  check(
    `${label}: Change brings the choices back`,
    (await count('[data-act=prepuse]')) === 2 && !(await data()).e_better_q && !(await count('.finishline.met'))
  );
  await tap('[data-act=prepuse]');

  // during the visit
  await open('x_arrive');
  check(`${label}: no reminder on a step where it does not belong`, !(await count('#prepStrip')));
  await open('x_discovery');
  const order = await p.evaluate(() => {
    const y = s => document.querySelector(s).getBoundingClientRect().top;
    return y('#qeCard') < y('#prepStrip') && document.querySelector('#qeQ').innerText;
  });
  check(
    `${label}: in Discovery it sits under the next question, not asked yet, and practicing it did not count`,
    order && (await p.getAttribute('#prepStrip', 'aria-pressed')) === 'false',
    order
  );
  await shot('reminder', '#qeCard', '#prepStrip');
  await say('R', 'How long have you lived here?');
  check(`${label}: another question does not check it`, !(await count('.prep-strip.done')));
  await say('H', 'About ten years.');
  await say('R', 'So how do you feel about your summer power bills?');
  check(
    `${label}: hearing it checks it`,
    /Today’s question, asked/.test(await text('.prep-strip.done')),
    await text('#prepStrip')
  );
  await shot('asked', '#qeCard', '#prepStrip');
  await tap('#prepStrip');
  check(`${label}: a tap takes the check off`, !(await count('.prep-strip.done')));
  await tap('#prepStrip');
  check(`${label}: and puts it back`, (await count('.prep-strip.done')) === 1);
  record = await p.evaluate(() => PREP.record());
  check(
    `${label}: saved with the visit`,
    record.q === BILLS &&
      record.id === 'x5.14' &&
      record.kind === 'leading' &&
      record.asked === true &&
      record.step === 'Discovery',
    record
  );
  await p.reload();
  await p.waitForTimeout(600);
  check(`${label}: kept when the app restarts`, await p.evaluate(() => F.prep.q && F.prep.asked.step === 'Discovery'));

  // the next visit
  await open('x_prepare', true);
  t = await text('#prepLast');
  check(`${label}: the next Prepare step says they asked it`, t.includes(BILLS) && t.includes('You asked it.'), t);
  await shot('next-time', '#prepCard');
  await tap('.prep-own [data-act=prepwrite]');
  check(
    `${label}: the box to write is ready to type in`,
    await p.evaluate(() => document.activeElement.id === 'prepOwn')
  );
  await tap('[data-act=prepown]');
  check(`${label}: an empty box picks nothing`, !(await data()).e_better_q);
  await p.locator('#prepOwn').fill('Do you like the <b>house</b>?');
  check(`${label}: a gentle tip on a weak one`, /Open it up/.test(await text('#prepTip')), await text('#prepTip'));
  await p.evaluate(() => window.refresh());
  check(`${label}: what they typed stays`, (await p.inputValue('#prepOwn')) === 'Do you like the <b>house</b>?');
  check(`${label}: the buttons still fit`, !(await fits()).length, await fits());
  await shot('own', '.prep-own');
  await p.locator('#prepOwn').fill('How do you use the upstairs?');
  check(`${label}: no tip on a good one`, !(await text('#prepTip')));
  await p.locator('#prepOwn').fill('Which <b>rooms</b> matter most?');
  await tap('[data-act=prepown]');
  check(
    `${label}: their own question is used as they typed it`,
    (await data()).e_better_q === 'Which <b>rooms</b> matter most?' &&
      !(await count('#prepCard p b')) &&
      (await p.evaluate(() => PREP.record().from)) === 'own'
  );
  await open('x_prepare', true);
  t = await text('#prepLast');
  check(
    `${label}: a question that was not heard says so, without blame`,
    t.includes('Which <b>rooms</b> matter most?') && t.includes('didn’t hear you ask it'),
    t
  );
  await tap('[data-act=demofill]');
  check(
    `${label}: “Fill demo values” still works`,
    /How is that affecting you\?/.test(await text('.prep-done')),
    await text('#prepCard')
  );
  await p.context().close();
}

/* ---------- 2. signed in ---------- */
{
  const p = await newPage(PHONE, 'signed in');
  await signedIn(p, './fake-supabase.js');
  const at = days => new Date(Date.now() - days * 864e5).toISOString();
  const visit = (id, days, x) =>
    Object.assign({ id, track: 'sales', started_at: at(days), total: 50, best: null, weak: [] }, x);
  await p.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    window.__rpc = {
      my_discovery: async () => {
        if (window.__offline) throw new Error('Failed to fetch');
        return { data: window.__d, error: null };
      },
    };
  });
  await p.goto(FIELD);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn && Backend.me());
  await p.waitForTimeout(500);
  const { open, tap, text, count, shot, say } = tools(p, PHONE, 'signed-in');
  let n = 0;
  /** A new visit, with what the server answers (null: no signal). */
  const start = async d => {
    await p.evaluate(d => {
      window.__offline = d === null;
      window.__d = d;
    }, d);
    await open('x_prepare', true, `0a1b2c3d-1111-4222-8333-44445555000${n++}`);
    await p.waitForTimeout(250);
    return text('#prepCard');
  };
  const older = visit('v0', 9, { weak: undefined, best: { text: 'What is it like up there?' } });
  let t = await start({ visits: [older], picks: [] });
  check(
    'signed in: a visit from before 0.45.0 is not reviewed; a starter question, and no sample',
    /No recorded visit to review yet/.test(t) && t.includes('“How is that affecting you?”') && !/Sample/i.test(t),
    t
  );
  await shot('starter', '#prepCard');

  const weak = [
    {
      kind: 'opening',
      text: 'What color is the <i>dust</i>?',
      topic: 'comfort',
      better: 'x5.30',
      moment: { at: '4:10' },
    },
    { kind: 'closed', text: 'Do you like it here?', topic: 'general', better: null, moment: { at: '5:10' } },
  ];
  t = await start({
    visits: [
      visit('t1', 1, { track: 'tech', weak: [{ kind: 'closed', text: 'Tech visit?' }] }),
      visit('v1', 2, { weak }),
    ],
    picks: [{ id: 'v1', started_at: at(2), q: BILLS, asked: false }],
  });
  const date = new Date(at(2)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  check(
    'signed in: their latest sales visit, with its date; a missed opening names the subject',
    t.includes(`From your visit on ${date}.`) &&
      t.includes('Missed opening. They had just told you more about comfort.') &&
      t.includes('What color is the <i>dust</i>?') &&
      !(await count('#prepCard i')) &&
      !t.includes('Tech visit?'),
    t
  );
  check(
    'signed in: no template question fits: the tip, and they write their own',
    t.includes('Open it up: start with') && (await count('[data-act=prepwrite][data-kind=closed]')) === 1,
    t
  );
  check(
    'signed in: what they picked last time',
    t.includes('The app didn’t hear you ask it.'),
    await text('#prepLast')
  );
  await shot('opening', '#prepCard');

  const same = t;
  t = await start(null);
  check('no signal: the last review kept on the device', t === same, t);
  await tap('[data-act=prepuse]');
  await open('x_discovery');
  await say('R', 'How is that affecting you?');
  const row = await p.evaluate(async () => {
    VS.capture(true);
    await new Promise(r => setTimeout(r, 600));
    return PREP.record();
  });
  check('signed in: the pick works on its habit', row.kind === 'opening' && row.asked, row);

  t = await start({
    visits: [visit('v2', 1, { best: { text: 'How often does it happen?', rung: 'facts' } })],
    picks: [],
  });
  check(
    'every question was good: their best one, and one a level deeper',
    t.includes('Your best question last time') &&
      t.includes('How often does it happen?') &&
      t.includes('Go one level deeper') &&
      t.includes('“How is that affecting you?”'),
    t
  );
  check('a pick that was not sent yet still counts as last time', t.includes('You asked it.'), t);
  await shot('deeper', '#prepCard');
  t = await start({ visits: [visit('v3', 1, { best: { text: 'How is your mom since the surgery?' } })], picks: [] });
  check('a painful question is never shown back', !/surgery/.test(t) && /Try this one today/.test(t), t);

  // someone else signs in on this phone, with no signal
  await p.evaluate(() => {
    const k = JSON.parse(localStorage.getItem('whcoach_prepare'));
    localStorage.setItem('whcoach_prepare', JSON.stringify(Object.assign(k, { who: 'someone-else' })));
  });
  t = await start(null);
  check(
    'another person’s review is never shown',
    /No recorded visit to review yet/.test(t) && !(await count('#prepLast')),
    t
  );
  await p.context().close();
}

/* ---------- 3. console ---------- */
{
  const p = await newPage({ width: 1180, height: 1000 }, 'console');
  await signedIn(p, './fake-supabase-console.js');
  const IID = '5d0c6c0e-1111-4222-8333-944455556677';
  const bundle = {
    interaction: { id: IID, started_at: '2026-12-27T20:00:00Z', track: 'sales', status: 'completed' },
    employee: { id: 'm-t', name: 'Tech A' },
    field_data: { job: { home: 'Job 7' }, data: {}, prepare: record },
  };
  for (const k of 'recordings consent coach notes options steps priorities scores checklist insights transcript'.split(
    ' '
  ))
    bundle[k] = [];
  await p.addInitScript(b => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', 'manager');
    window.__b = b;
    window.__rpc = { interaction_bundle: async () => ({ data: window.__b, error: null }) };
  }, bundle);
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.waitForTimeout(400);
  const show = async change => {
    await p.evaluate(
      ([iid, change]) => {
        Object.assign(window.__b.field_data, change.field_data);
        Object.assign(window.__b, change.bundle);
        V.view = 'visits';
        openVisit(iid);
      },
      [IID, change]
    );
    await p.waitForTimeout(400);
    return p.evaluate(() => (document.querySelector('#prepared') || {}).innerText || '');
  };
  let t = await show({});
  check(
    'console: the question, the habit and the result',
    [`“${BILLS}”`, 'Leading questions', 'Asked in Discovery'].every(x => t.includes(x)),
    t
  );
  if (SHOTS) await p.locator('#prepared').screenshot({ path: `${SHOTS}/console-visit.png` });
  const missed = Object.assign({}, record, { asked: false, step: null, q: 'How do you <i>feel</i> about it all?' });
  t = await show({ field_data: { prepare: missed } });
  check(
    'console: not heard, and their words as text',
    t.includes('Not heard on this visit') && t.includes('<i>feel</i>') && !(await p.locator('#prepared i').count()),
    t
  );
  const line = { speaker: 'employee', text: 'So how do you feel about it all?', start_ms: 65000, end_ms: 67000 };
  t = await show({
    field_data: { prepare: Object.assign({}, missed, { q: 'How do you feel about it all?' }) },
    bundle: { transcript: [line] },
  });
  check('console: the phone missed it, the transcript did not', /Asked at 1:05/.test(t), t);
  t = await show({ field_data: { prepare: undefined } });
  check('console: nothing prepared, no card', !t);
  await p.context().close();
}

check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
await browser.close();
if (fails.length) {
  console.log('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL PREPARE STEP TESTS PASSED');
