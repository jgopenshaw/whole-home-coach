// 0.53.0: turnovers on the iPad (The Whole-Home Visit, upgrade 7). The console's part is in measures-e2e.mjs.
//  - one prompt with every reason, put away until something is new, never a replacement price
//  - setting the visit: only people who can take it, a day and a time, what is sent, changed, taken back, a no
//  - a repair at or over the limit, and "They want it fixed today"
//  - the next person: Today, the handoff, and a visit that starts from it
//  - two salespeople and one bundle: prices and bonuses hold, approved work counts and can't be changed
//  - a water call can't finish without a test, a visit set, or their no
//  - signed in: what goes to the server, no signal, the office's answer, and no sample data
// SHOTS=<folder> also saves the pictures for the pull request.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
const SHOT = process.env.SHOTS;
if (SHOT) mkdirSync(SHOT, { recursive: true });
const FIELD = 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  errors = [];
let passed = 0;
const check = (name, ok, detail) => {
  if (ok) passed++;
  else fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
/** The field app. fake: signed in, with the test double for the database. setup: a script that runs before the app. */
async function open(o = {}) {
  const ctx =
    o.ctx ||
    (await browser.newContext({ viewport: o.size || { width: 820, height: 1300 }, deviceScaleFactor: SHOT ? 2 : 1 }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(o.setup || '');
  await page.addInitScript(
    ([t, x]) => {
      window.TURN_DEMO_MS = 600;
      localStorage.setItem('whcoach_role', JSON.stringify(t));
      localStorage.setItem('whcoach_demo_trades', JSON.stringify(x));
    },
    [o.track || 'tech', o.trades || { role: 'tech', trade: 'hvac' }]
  );
  await page.route(/emqx|hivemq|huggingface|jsdelivr/, r => r.abort());
  if (o.fake) {
    await page.addInitScript(() => localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' })));
    const body = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
    await page.route('**/js/vendor/supabase.js', r =>
      r.fulfill({
        contentType: 'application/javascript',
        body: o.sales ? body.replace("role: 'tech'", `role: 'sales', sell_trades: ${o.sales}`) : body,
      })
    );
    await page.route('**/js/config.js', async r => {
      const text = await (await r.fetch()).text();
      r.fulfill({
        contentType: 'application/javascript',
        body: text
          .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
          .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'"),
      });
    });
    await page.route('https://fake.supabase.co/**', r =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    );
  }
  await page.goto(FIELD);
  await page.waitForTimeout(900);
  if (!o.fake) {
    await page.evaluate(t => Services.process.importPublished(visitSeed(t)), o.track || 'tech');
    await page.reload();
    await page.waitForTimeout(900);
  } else
    await page.evaluate(t => {
      P = visitSeed(t);
      renderToday();
    }, o.track || 'tech');
  return page;
}
const go = async (page, key) => {
  await page.evaluate(k => {
    F.v = null;
    F.turnPage = null;
    F.idx = visibleSteps().findIndex(s => s.key === k);
    renderField();
  }, key);
};
/** A home with an older system: the visit on it, at step 6. */
async function begin(page, o = {}) {
  await page.evaluate(
    ([lead, health]) => {
      F.consent = 'yes';
      F.tx = [];
      F.timers.forEach(clearTimeout);
      F.vSuggested = true;
      F.data.v_lead = lead;
      F.data.v_health = VISIT_HEALTH[health];
      F.data.e_top_pain = 'The upstairs bedroom is an oven';
    },
    [o.lead || 'tuneup', o.health || 'yes']
  );
  await go(page, 'assessment');
}
async function visit(o = {}) {
  const page = await open(o);
  await page.click('[data-act=openjob] >> nth=0');
  await page.click('[data-act=start]');
  await page.waitForTimeout(300);
  await begin(page, o);
  return page;
}
const heard = (page, text) =>
  page.evaluate(t => {
    F.tx.push({ sp: 'H', text: t, at: '0:00' });
    renderField();
  }, text);
const bag = (page, o) =>
  page.evaluate(x => {
    for (const [m, d] of Object.entries(x)) Object.assign(HH.bag(m), d);
    renderField();
  }, o);
const yeses = page =>
  page.evaluate(() => Object.assign(F.data, { e_yes_company: 'Yes', e_yes_solution: 'Yes', v_price_shown: 'done' }));
const txt = async (page, sel) => {
  const l = page.locator(sel);
  return (await l.count()) ? (await l.first().textContent()).replace(/\s+/g, ' ').trim() : '';
};
const has = (page, sel) => page.locator(sel).count();
const tap = async (page, text, root = '#phone') => {
  await page
    .locator(root + ' button', { hasText: text })
    .first()
    .click();
  await page.waitForTimeout(60);
};
const shot = async (page, name, sel) => {
  if (!SHOT) return;
  if (sel) await page.locator(sel).first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOT}/${name}.png` });
};
const MONEY = /\$\s?\d/;

// ---------- one prompt ----------
const t = await visit();
check('nothing to say yet', !(await has(t, '#askTurn')));
await bag(t, { hvac: { sysType: 'ac', age: 12 }, wh: { type: 'tank', age: 9 } });
await heard(t, 'What would a new system even run us?');
let c = await txt(t, '#askTurn');
check(
  'one prompt, with every reason',
  (await has(t, '#askTurn')) === 1 &&
    /They asked what a new one costs/.test(c) &&
    /What would a new system even run us\?/.test(c) &&
    /The system is 12 years old/.test(c) &&
    /The water heater is 9 years old/.test(c),
  c
);
check(
  'in the words of the process, with no price',
  /real answer, not a guess/.test(c) && /Lee can measure the home/.test(c) && !MONEY.test(c),
  c
);
check('age never says a fault was found', /Working today, and at risk of failure at its age/.test(c), c);
await shot(t, 'prompt');
await tap(t, 'Not now');
check('"Not now" puts it away', !(await has(t, '#askTurn')));
await go(t, 'discovery');
check('on every step', !(await has(t, '#askTurn')));
await go(t, 'assessment');
await bag(t, { elec: { age: 20 } });
c = await txt(t, '#askTurn');
check('something new brings it back, with every reason', /panel is 20 years old/.test(c) && /asked what/.test(c), c);
await heard(t, 'There is a burning smell by the panel.');
check('anything unsafe comes first', (await has(t, '#askHold')) === 1 && !(await has(t, '#askTurn')));
await tap(t, 'It’s handled');
check('then the prompt', (await has(t, '#askTurn')) === 1);

// ---------- setting the visit ----------
await tap(t, 'Set it up now');
c = await txt(t, '#turnPage');
check(
  'the page to set the visit',
  /Set the visit before you leave/.test(await txt(t, '.ph-head')),
  await txt(t, '.ph-head')
);
const names = () => t.locator('.tn-who button').evaluateAll(l => l.map(b => b.querySelector('b').textContent));
check('only people who can take it', (await names()).join() === 'Lee,Priya,Whoever is best', await names());
check('one true thing about them', /Lee has designed over 400 systems here/.test(c), c);
check('their words are there', (await t.inputValue('#tnWords')) === 'The upstairs bedroom is an oven');
await tap(t, 'Send it to Lee');
check('not without a day and a time', /Pick the day and the time/.test(await txt(t, '#turnPage .v-err')));
await t.click('[data-act=tnday] >> nth=1');
await t.click('[data-act=tnpart][data-part=morning]');
await t.fill('#tnDecides', 'Both of them, after 9');
await t.fill('#tnPromised', 'Lee will bring the <b>attic</b> photos');
await shot(t, 'set-the-visit');
if (SHOT) {
  await t.setViewportSize({ width: 390, height: 844 });
  await shot(t, 'set-the-visit-phone');
}
await t.setViewportSize({ width: 390, height: 844 });
check('fits a phone', (await t.evaluate(() => document.documentElement.scrollWidth)) <= 390);
await t.setViewportSize({ width: 820, height: 1300 });
await tap(t, 'Send it to Lee');
c = await txt(t, '#phone');
check('sent, waiting for the office', /Lee has what they need/.test(c) && /Waiting for the office/.test(c), c);
await shot(t, 'sent');
await t.waitForTimeout(900);
c = await txt(t, '#turnPage');
check('then on the calendar', /On the calendar/.test(c), c);
await tap(t, 'Done');
await go(t, 'options');
c = await txt(t, '#turnover');
check(
  'step 8: what is set, and what is still open',
  /Heating and cooling, with Lee/.test(c) && /water heater is 9 years old/.test(c) && !/They asked/.test(c),
  c
);
check(
  'step 8 fills itself in',
  await t.evaluate(() => F.data.v_turn === 'Set for a day' && !!F.data.v_turn_day && F.data.v_turn_time === 'Morning')
);
await shot(t, 'step8', '#turnover');
await tap(t, 'They said no', '#turnover');
c = await txt(t, '#turnover');
check('a no is kept', /They said no to: Electrical, plumbing/i.test(c) && !/Set the visit/.test(c), c);
await bag(t, { wh: { age: 10 } });
await go(t, 'assessment');
check('and never asked again', !(await has(t, '#askTurn')));
await go(t, 'options');
await tap(t, 'They changed their mind');
check('unless they change their mind', /Set the visit/.test(await txt(t, '#turnover')));
await tap(t, 'Change it');
await t.click('[data-act=tnpart][data-part=evening]');
await t.selectOption('#tnFor', 'test:water');
check('water goes to someone approved for water', (await names()).join() === 'Priya,Whoever is best', await names());
await t.selectOption('#tnFor', 'sale:hvac');
await tap(t, 'Lee');
await tap(t, 'Save the change');
check(
  'a change is sent as a new version',
  await t.evaluate(() => TURNS.sent()[0].rev === 2 && TURNS.sent()[0].part === 'evening' && TURNS.sent().length === 1)
);
await tap(t, 'Take it back');
check('taken back', await t.evaluate(() => !TURNS.sent().length && F.turns.some(x => x.status === 'withdrawn')));
check(
  'the measures get reasons, never words',
  await t.evaluate(
    () =>
      F.data.v_why_turn.includes('asked') &&
      F.data.v_why_turn.includes('age_hvac') &&
      !/run us/.test(JSON.stringify(F.data))
  ),
  await t.evaluate(() => F.data.v_why_turn)
);

// ---------- a repair at or over the limit ----------
const r = await visit();
await r.evaluate(() => {
  F.data.v_repairs = [
    { id: 'r1', name: 'Replace the compressor', note: 'Not starting' },
    { id: 'r2', name: 'New thermostat', note: '' },
  ];
  F.data.v_price = { r1: TurnoverRules.get().repair_limit, r2: 285 };
});
await yeses(r);
await go(r, 'checkin');
c = await txt(r, '#askTurn');
check('a repair at the limit brings it up, without a price', /This repair is a big one/.test(c) && !MONEY.test(c), c);
await go(r, 'close');
c = await txt(r, '#phone .ph-body');
check(
  'the price, the limit, and the visit first',
  /Two ways to handle this/.test(await txt(r, '.ph-head h2')) &&
    /limit for a repair is \$3,000/.test(c) &&
    /Set the visit with Lee/.test(c) &&
    (await has(r, '[data-act=vyes]')) === 1,
  c
);
check('one prompt, not two', !(await has(r, '#askTurn')));
await shot(r, 'repair-limit', '#repairLimit .tn-quiet');
await tap(r, 'They want it fixed today');
check(
  'fixed today: approved, and the leader sees it',
  await r.evaluate(
    () => F.data.v_over.total === 3000 && /compressor/.test(F.data.e_choice) && VISITUI.tiers()[0].total === 3000
  ),
  await r.evaluate(() => [F.data.v_over, F.data.e_choice])
);
await r.evaluate(() => {
  F.data.v_price = { r1: 900, r2: 285 };
  renderField();
});
check(
  'a lower price is a repair like any other',
  await r.evaluate(() => !F.data.v_over && !document.querySelector('#repairLimit'))
);

// ---------- a water call ----------
const w = await visit({ lead: 'water', trades: { role: 'tech', trade: 'plumbing' }, health: 'no' });
c = await txt(w, '#askTurn');
check(
  'not approved for water: set the test',
  /They called about their water/.test(c) &&
    /Every water call includes a test/.test(c) &&
    /Set the test with Priya/.test(c),
  c
);
await shot(w, 'water');
await go(w, 'afteryes');
const finish = async p => {
  await p.click('[data-act=next]');
  if (await has(p, '[data-act=gatemove]')) {
    await p.click('[data-act=gatemove]');
    await p.click('[data-act=gatereason] >> nth=0');
    await p.click('[data-act=gatego]');
  }
  await p.waitForTimeout(100);
};
await finish(w);
check(
  'it can’t finish without a test or an answer',
  (await has(w, '#waterStop')) === 1 && (await w.evaluate(() => F.screen)) === 'step'
);
await shot(w, 'water-stop');
await tap(w, 'They said no to a test');
await finish(w);
check('their no is an answer', (await w.evaluate(() => F.screen)) === 'sync');
const w2 = await visit({ lead: 'water', track: 'sales', trades: { role: 'sales', sell_trades: ['water'] } });
check('approved for water: no turnover', !(await has(w2, '#askTurn')));
await go(w2, 'afteryes');
await finish(w2);
check('but the test itself', /Go to the water test/.test(await txt(w2, '#waterStop')), await txt(w2, '#waterStop'));
await bag(w2, { water: { hard: 18 } });
check('done once it is tested', !(await has(w2, '#waterStop')));

// ---------- the next person ----------
const s = await open({ track: 'sales', trades: { role: 'sales', sell_trades: ['hvac', 'insulation'] } });
c = await txt(s, '#turnIn');
check(
  'Today: turned over to you, with their words',
  /Rivera \(example\), Mesa/.test(c) && /from Sam/.test(c) && /upstairs bedroom is an oven/.test(c),
  c
);
await shot(s, 'today');
await tap(s, 'See what Sam found', '#turnIn');
c = await txt(s, '#handoff');
check(
  'the handoff has everything',
  [
    'In their words',
    'Why they called',
    'Why it’s yours',
    'Who decides',
    'How they like to decide',
    'What Sam promised',
    'One duct in the attic',
    'Now',
    'Next 12 months',
  ].every(x => c.includes(x)),
  c
);
await tap(s, 'See all 7 areas', '#handoff');
check('and every area', (await has(s, '#tnAreas .sc-row')) === 7);
if (SHOT) await s.screenshot({ path: `${SHOT}/handoff.png`, fullPage: true });
await s.fill('#tnJob', '');
await tap(s, 'Start this visit', '#handoff');
check('a job number is needed', /job number/i.test(await txt(s, '#handoff .v-err')));
await s.fill('#tnJob', '20500');
await tap(s, 'Start this visit', '#handoff');
await s.click('[data-act=start]');
await s.waitForTimeout(200);
c = await txt(s, '#turnFrom');
check(
  'it starts with their words, not from the beginning',
  /Sam told me: ‘The upstairs bedroom is an oven\.’ Did I get that right\?/.test(c),
  c
);
check(
  'the scorecard and their words are in it',
  await s.evaluate(
    () =>
      HOMECARD.rows().length === 7 &&
      F.data.e_top_pain.includes('oven') &&
      VISIT.health() === 'yes' &&
      F.data.f_bstyle === 'Show the work'
  )
);
await shot(s, 'next-visit');
await tap(s, 'See what Sam found');
check(
  'the handoff is one tap away',
  /What Sam found/.test(await txt(s, '.ph-head')) && (await has(s, '#phone #tnAreas')) === 1
);
await tap(s, 'Back to the visit');

// ---------- two salespeople, one bundle ----------
const a = await visit({
  track: 'sales',
  lead: 'replace',
  trades: { role: 'sales', sell_trades: ['hvac', 'insulation'] },
});
await bag(a, {
  hvac: { sysType: 'ac', age: 14, tons: '3' },
  air: { plenum: 'clean', blower: 'clean', fCond: 'clean', fType: 'pleated' },
  ins: { depth: 3 },
  water: { hard: 18, soft: 'none', ro: 'no' },
});
await go(a, 'options');
c = await txt(a, '#turnover');
check('a salesperson turns over what they can’t sell', /You aren’t approved for water/.test(c), c);
await tap(a, 'Set the visit', '#turnover');
await a.click('[data-act=tnday] >> nth=0');
await a.click('[data-act=tnpart][data-part=afternoon]');
await tap(a, 'Send it to Priya');
await tap(a, 'Done');
await yeses(a);
await a.evaluate(() => (F.data.f_outcome = 'Sold today'));
await go(a, 'close');
await a.click('[data-act=vmine] >> nth=-1');
c = await txt(a, '[data-hold]');
check(
  'the first one holds the bonuses open',
  /Water, with Priya/.test(c) &&
    /stay open until .* or until Priya’s visit is done if that’s later/.test(c) &&
    /counts toward your free bonuses/.test(c),
  c
);
await shot(a, 'hold', '[data-hold]');
const first = await a.evaluate(() => {
  const o = HH.options().find(x => x.id === HH.state().mine);
  return {
    total: o.total,
    tier: o.tier,
    given: o.given.map(g => g.id),
    rows: o.rows.length,
    until: HH.shownEst().until,
  };
});
// the same iPad, now Priya
await a.evaluate(() => TURNS.put(Object.assign({}, TURNS.sent()[0])));
const b = await open({ ctx: a.context(), track: 'sales', trades: { role: 'sales', sell_trades: ['water'] } });
await b.evaluate(() => {
  F = freshVisit(null);
  renderToday();
});
await b.click('#turnIn [data-act=tnopen] >> nth=0');
c = await txt(b, '#handoff');
check(
  'Priya sees what was approved',
  /Already approved with/.test(c) && c.includes(first.total.toLocaleString('en-US')),
  c
);
await tap(b, 'Start this visit', '#handoff');
await b.click('[data-act=start]');
await b.waitForTimeout(200);
await b.evaluate(() => (F.consent = 'yes'));
await bag(b, { water: { hard: 18, soft: 'none', ro: 'no' } });
await yeses(b);
await go(b, 'close');
const second = await b.evaluate(() => {
  const o = HH.options()[0];
  return {
    total: o.total,
    tier: o.tier,
    rows: o.rows.map(i => i.p),
    given: o.given.map(g => g.id),
    prior: o.prior.total,
    until: HH.shownEst().until,
    all: HH.bundle().items.map(i => i.p),
  };
});
check(
  'the second adds only the water, and it moves the bundle up',
  second.rows.join() === 'wt' &&
    second.tier === first.tier + 1 &&
    second.prior === first.total &&
    !second.all.includes('sys') &&
    !second.given.some(g => first.given.includes(g)),
  { first, second }
);
check('the same prices hold', second.until >= first.until);
c = await txt(b, '#phone .ph-body');
check(
  'one bundle, with the first part locked',
  /Already approved with/.test(c) &&
    /You can’t change/.test(c) &&
    c.includes((first.total + second.total).toLocaleString('en-US')) &&
    /What you add reaches tier/.test(c),
  c
);
await shot(b, 'one-bundle', '[data-act=vmine]');
await b.click('[data-act=vmine] >> nth=0');
check(
  'the first one hears what was added',
  await b.evaluate(() => {
    const x = TURNS.record().result;
    return x.added.length === 1 && /water/i.test(x.added[0]) && x.total > 0;
  })
);

// ---------- signed in ----------
const PEOPLE = `[{ id: 'p1', name: 'Priya Water', role: 'sales', sell_trades: ['hvac', 'water'], vouch: null }, { id: 'p2', name: 'Alex Volt', role: 'tech', trade: 'electrical' }]`;
const base = `window.__out = []; window.__in = []; window.__rpc = {
  turnover_people: async () => ({ data: ${PEOPLE}, error: null }),
  my_turnovers: async () => (window.__down ? { data: null, error: { message: 'down' } } : { data: { in: window.__in, out: window.__out }, error: null }),
  open_turnover: async a => ({ data: Object.assign({}, window.__in.find(x => x.id === a.p_id), window.__handoff), error: null }),
  find_homes: async () => ({ data: [], error: null }) };`;
const g = await open({ fake: true, setup: base });
check('signed in: no sample turnovers', !(await has(g, '#turnIn')));
await g.click('[data-act=nvopen]');
await g.fill('#nvJob', '8001');
await g.click('[data-act=nvtype] >> nth=0');
await g.fill('#nvLast', 'Rivera');
await g.click('[data-act=nvstart]');
await g.waitForTimeout(300);
await g.evaluate(() => {
  F.consent = 'yes';
  F.t0 = Date.now();
  F.screen = 'step';
  VS.ensure && VS.ensure();
  setView('visit');
});
await begin(g);
await bag(g, { hvac: { sysType: 'ac', age: 12 } });
await tap(g, 'Set it up now');
check('no true thing saved: say one of your own', /in your own words/.test(await txt(g, '#turnPage')));
await g.context().setOffline(true);
await g.click('[data-act=tnday] >> nth=0');
await g.click('[data-act=tnpart][data-part=morning]');
await tap(g, 'Send it to Priya');
c = await txt(g, '#turnPage');
check('no signal: it waits on the device', /Waiting for signal/.test(c) && /sends itself later/.test(c), c);
await shot(g, 'no-signal');
await g.context().setOffline(false);
await g.evaluate(() => (VS.capture(), Backend.flush()));
await g.waitForTimeout(500);
const row = await g.evaluate(() =>
  window.__sb.writes
    .filter(x => x.table === 'turnovers')
    .flatMap(x => x.rows)
    .pop()
);
check(
  'then it goes to the database, for the right person',
  row &&
    row.to_member === 'p1' &&
    row.kind === 'sale' &&
    row.trade === 'hvac' &&
    row.part === 'morning' &&
    row.rev === 1 &&
    !!row.set_at &&
    !!row.interaction_id &&
    row.doc.words.includes('oven') &&
    row.doc.lead === 'tuneup',
  row
);
check(
  'no price of a replacement in it',
  row && !row.doc.bundle && !MONEY.test(JSON.stringify(row.doc)),
  row && row.doc
);
check(
  'the visit goes first',
  await g.evaluate(() => {
    const l = window.__sb.writes.map(x => x.table);
    return l.indexOf('interactions') >= 0 && l.indexOf('interactions') < l.indexOf('turnovers');
  })
);
await g.evaluate(id => {
  window.__out = [
    {
      id,
      rev: 1,
      kind: 'sale',
      trade: 'hvac',
      status: 'calendar',
      to: 'Priya',
      to_id: 'p1',
      day: '2030-01-07',
      part: 'evening',
      job: '8001',
      name: 'Rivera',
      city: 'Mesa',
    },
  ];
  return TURNS.load(true);
}, row.id);
c = await txt(g, '#turnPage');
check('the office’s answer shows, with its new time', /On the calendar/.test(c) && /January 7, evening/.test(c), c);
await g.evaluate(() => {
  window.__out[0].status = 'done';
  window.__out[0].result = { outcome: 'Sold today', added: ['Water <i>softener'], total: null };
  F = freshVisit(null);
  setView('today');
  return TURNS.load(true);
});
c = await txt(g, '#turnOut');
check('Today: how it went', /They added: Water <i>softener/.test(c) && /Visit done/.test(c), c);

const h = await open({
  fake: true,
  track: 'sales',
  sales: "['water']",
  setup:
    base +
    `window.__in = [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', rev: 1, visit: 'v', kind: 'test', trade: 'water', status: 'calendar', day: '2030-01-07', part: 'morning', from: 'Sam', to: 'Me', ref: 'job:8001', name: 'Rivera', city: 'Mesa', state: 'NV', job: '8001', words: 'Spots <b>everywhere' }];
     window.__handoff = { doc: { why: 'Tune-up', lead: 'tuneup', words: 'Spots <b>everywhere', reasons: [] }, scorecard: { v: 1, at: '2029-12-29T00:00:00Z', by: 'Sam', units: ['System 1'], areas: [{ k: 'water', n: 'Water quality', l: 1, w: 'Scale on the faucets.', from: '2029-12-29T00:00:00Z' }], plan: [{ k: 'water', c: 'later' }] } };`,
});
await h.waitForTimeout(400);
check(
  'signed in: the real one is on Today',
  (await has(h, '#turnIn [data-in]')) === 1 && /Spots <b>everywhere/.test(await txt(h, '#turnIn')),
  await txt(h, '#turnIn')
);
await h.context().setOffline(true);
await tap(h, 'See what Sam found', '#turnIn');
check(
  'the handoff opens with no signal',
  /Scale on the faucets/.test(await txt(h, '#handoff')),
  await txt(h, '#handoff')
);
await tap(h, 'Start this visit', '#handoff');
const rec = await h.evaluate(() => ({ job: F.job, t: TURNS.record(), rows: HOMECARD.rows().length }));
check(
  'the second visit is for the same home, and names its turnover',
  rec.job.customerId === 'job:8001' && rec.t.id === 'aaaaaaaa-0000-4000-8000-000000000001' && rec.rows === 1,
  rec
);
check(
  'someone else on this device doesn’t see it',
  await h.evaluate(() => {
    const m = Backend.me;
    Backend.me = () => Object.assign({}, m(), { id: 'other' });
    const n = TURNS.incoming().length;
    Backend.me = m;
    return n === 0 && !/Spots/.test(localStorage.getItem('whcoach_turns') || '');
  })
);

// ---------- the older template ----------
const old = await open();
await old.evaluate(() => Services.process.importPublished(expertSeed()));
await old.reload();
await old.waitForTimeout(900);
await old.click('[data-act=openjob] >> nth=0');
await old.click('[data-act=start]');
await old.waitForTimeout(300);
check(
  'The Expert in the Room shows none of it',
  await old.evaluate(() => !document.querySelector('#askTurn,#turnover,#turnFrom') && !TURNS.reasons().length)
);

await browser.close();
if (fails.length || errors.length) {
  console.log('FAILED', fails.length, 'of', passed + fails.length);
  fails.forEach(x => console.log(' -', x));
  errors.forEach(x => console.log(' ! page error:', x));
  process.exit(1);
}
console.log(`turnovers: ${passed} checks passed`);
