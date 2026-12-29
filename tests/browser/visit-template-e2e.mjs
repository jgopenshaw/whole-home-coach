// 0.50.0: The Whole-Home Visit template (upgrade 4).
//  - two built-in copies from one source; the older templates are as they were
//  - the lead card: suggested from the booking, sets the words, the areas and what they called about
//  - the health check: a no hides the rest of the home, a later yes brings it back
//  - who sees what: technician, plumber, salesperson with and without water
//  - no price before two yeses, and never a replacement price for a technician
//  - the table close: limit, approval, a change puts the price back, no signal, signed in through the server
//  - console: templates, lead cards, and the manager's answer
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = 'http://localhost:8765/',
  CONSOLE = 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  errors = [];
let passed = 0;
const check = (name, ok, detail) => {
  if (ok) passed++;
  else fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
async function open(url, { size = { width: 1024, height: 1100 }, init = () => {}, fake = '', ctx = null } = {}) {
  const page = await (ctx || (await browser.newContext({ viewport: size }))).newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.addInitScript(init);
  await page.route(/emqx|hivemq|huggingface|jsdelivr/, r => r.abort());
  if (fake) {
    await page.addInitScript(() => localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' })));
    const body = readFileSync(new URL(fake, import.meta.url), 'utf8');
    await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body }));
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
  await page.goto(url);
  await page.waitForTimeout(1300);
  return page;
}

const words = async (page, sel) => ((await page.textContent(sel)) || '').replace(/\s+/g, ' ').trim();
const tap = async (page, sel) => {
  await page.click(sel);
  await page.waitForTimeout(100);
};
const has = (page, sel) => page.locator(sel).count();
const DAY = ['prepare', 'arrive', 'introduction', 'contract', 'discovery', 'assessment', 'findings', 'options'];

/** A demo visit on this template. trades: what the person on the iPad may do. */
async function visit(track, trades, size) {
  const page = await open(FIELD, {
    size: size || { width: 820, height: 1400 },
    init: `if (!localStorage.getItem('whcoach_role')) { localStorage.setItem('whcoach_role', '"${track}"'); localStorage.setItem('whcoach_demo_trades', '${JSON.stringify(trades)}'); }`,
  });
  await page.evaluate(t => Services.process.importPublished(visitSeed(t)), track);
  await page.reload();
  await page.waitForTimeout(900);
  await page.click('[data-act=openjob] >> nth=0');
  await page.click('[data-act=start]');
  await page.waitForTimeout(300);
  return page;
}
const go = async (page, key, fill) => {
  await page.evaluate(k => {
    F.v = null;
    F.idx = visibleSteps().findIndex(s => s.key === k);
    renderField();
  }, key);
  if (fill) await page.locator('[data-act=demofill]').first().click();
  await page.waitForTimeout(120);
};
const fillDay = async (page, upTo = 'options') => {
  for (const k of DAY.slice(0, DAY.indexOf(upTo) + 1)) await go(page, k, true);
};
const pickText = (page, text) => page.locator('#phone button', { hasText: text }).first().click();
const PRICE = /\$\s?\d/;

// ---------- the template and its rules, without a screen ----------
const f = await open(FIELD, { init: () => localStorage.setItem('whcoach_role', '"sales"') });
const t = await f.evaluate(() => {
  const X = expertSeed(),
    [tech, sales] = ['tech', 'sales'].map(visitSeed),
    main = p => p.steps.filter(s => !s.sub),
    ids = p => p.steps.flatMap(s => s.fields.map(f => f.id));
  const text = JSON.stringify([tech, sales]);
  return {
    steps: [main(tech).length, main(sales).length],
    keys: [main(tech), main(sales)].map(l => l.map(s => s.key).join()),
    same: X.steps.map(s => s.key).join(),
    unique: [tech, sales].every(p => new Set(ids(p)).size === ids(p).length),
    shared: X.steps[8].fields.every(f => sales.steps.find(s => s.key === 'checkin').fields.some(y => y.id === f.id)),
    sub: [tech.steps.filter(s => s.sub).length, sales.steps.filter(s => s.sub).length],
    ids: [tech.id, sales.id, X.id],
    expert: X.steps.some(s => s.head || s.special === 'v_areas' || s.fields.some(f => /^v_/.test(f.id))),
    marks: [...new Set(text.match(/\{\{[a-z_0-9]+\}\}/g))].filter(m => !isLiveKeyOk(m.slice(2, -2))),
    replace: /replacement price.*\$/.test(text),
  };
  function isLiveKeyOk(k) {
    return CompanyProfile.html(`{{${k}}}`, {}) !== `{{${k}}}`;
  }
});
check(
  '12 steps in both copies, in the same order as the shared template',
  t.steps.join() === '12,12' && t.keys.every(k => k === t.same),
  t
);
check('item ids are unique', t.unique);
check('the check-in is the shared one', t.shared);
check('the full tune-up is only in the technician copy', t.sub[0] === 5 && t.sub[1] === 0, t.sub);
check('ids of their own', new Set(t.ids).size === 3, t.ids);
check('the shared template is unchanged', !t.expert);
check('only known placeholders', !t.marks.length, t.marks);

const lead = await f.evaluate(() => {
  const s = b => (LeadCards.suggest(b) || {}).id || null;
  return {
    booked: [
      '$79 tune-up special',
      'Duct cleaning',
      'AC not cooling',
      'Water heater leaking',
      'Comfort consult: replacement options',
      'Panel upgrade',
      '',
    ].map(s),
    n: LeadCards.list().length,
    orders: LeadCards.list().every(c => new Set(LeadCards.order(c)).size === 7),
    pair: LeadCards.reasonAreas(LeadCards.list().find(c => c.first[0] === 'wh')).join(),
    bad: LeadCards.norm({ cards: [{ id: 'x', name: 'My card', first: ['nope'], bridge: 5 }, { id: 'x' }, null] }).cards,
  };
});
check('eight lead cards, each with every area once', lead.n === 8 && lead.orders, lead);
check(
  'the booking suggests a card',
  lead.booked.slice(0, 5).join() === 'tuneup,duct,repair,plumbing,replace' && lead.booked[6] === null,
  lead.booked
);
check('a water heater call covers the plumbing too', lead.pair === 'wh,plumb', lead.pair);
check(
  'broken cards are made safe',
  lead.bad.length === 1 && lead.bad[0].first.length === 1 && lead.bad[0].bridge === '',
  lead.bad
);

const held = await f.evaluate(() => {
  const s = visitSeed('sales').steps.find(x => x.key === 'contract');
  return ['', 'no', 'yes'].map(h => GUIDE.lines(s, { their_reason: 'the tune-up' }, h).show.length);
});
check('the health check lines wait for the yes', held[0] < held[2] && held[1] === held[0], held);

// ---------- a salesperson, start to finish ----------
const s = await visit('sales', { sell_trades: [] });
check(
  'step 1 has the large heading',
  (await words(s, '.ph-head')).includes('Step 1 of 12 · Prepare Why did they call?') ||
    (await words(s, '.ph-head h2')) === 'Why did they call?'
);
check(
  'the booking picked the card',
  (await words(s, '#leadPick .on')) === 'Replacement estimate' &&
    (await words(s, '#leadPick')).includes('Suggested from the booking')
);
check(
  'and it says what to ask and check first',
  (await words(s, '#leadCard')).includes('Ask first') && (await words(s, '#leadCard')).includes('Check first')
);
const small = await s.evaluate(() =>
  [...document.querySelectorAll('#leadPick button')].map(b => b.offsetHeight).filter(h => h < 52)
);
check('large buttons', !small.length, small);
await tap(s, '#leadPick [data-id=water]');
await go(s, 'introduction');
const intro = await words(s, '#phone');
check(
  'the introduction starts with their reason and names every trade',
  /I’m here for your water/.test(intro) && /plumbing/.test(intro) && /insulation/.test(intro),
  intro.slice(0, 900)
);
await go(s, 'prepare');
await tap(s, '#leadPick [data-id=replace]');

await go(s, 'assessment');
check(
  'before anyone asks: only what they called about',
  (await has(s, '[data-act=varea]')) === 1 &&
    (await words(s, '#healthAsk')).includes('Ask about the health check in step 4')
);
await go(s, 'contract');
await pickText(s, 'No, just what I called about');
await s.waitForTimeout(120);
check(
  'a no says what to say and what changes',
  (await words(s, '#phone')).includes('No problem at all.') && (await words(s, '#healthNo')).includes('hidden')
);
await go(s, 'assessment');
check('a no keeps to their reason', (await has(s, '[data-act=varea]')) === 1 && (await has(s, '#areaRest')) === 0);
await go(s, 'findings');
check(
  'no scorecard after a no',
  (await words(s, '#phone')).includes('What they called about') &&
    !(await words(s, '#phone')).includes('The whole home')
);
await go(s, 'assessment');
await tap(s, '#healthAsk [data-act=vgoto]');
check('one tap back to the question', (await s.evaluate(() => curStep().key)) === 'contract');
await pickText(s, 'Yes, go ahead');
await s.waitForTimeout(120);
await go(s, 'assessment');
check('a later yes opens the whole home', (await has(s, '[data-act=varea]')) === 7);

await fillDay(s);
const options = await words(s, '.ph-body');
check(
  'three options, without a price',
  (await has(s, '[data-opt]')) === 3 && !PRICE.test(await words(s, '.v-opts')),
  options.slice(-900)
);
check(
  'what they kept is saved',
  (await s.evaluate(() => F.data.e_two)) === 'The priority bundle and The whole-home bundle',
  await s.evaluate(() => F.data.e_two)
);
await tap(s, '[data-act=vedit]');
check(
  'an option can be changed, still without prices',
  (await has(s, '#optEdit')) === 1 && !PRICE.test(await words(s, '#optEdit'))
);
await go(s, 'close');
check('no price before the check-in', (await has(s, '#priceLock')) === 1 && (await has(s, '[data-est]')) === 0);
await s.evaluate(() => (F.data.e_yes_company = 'Yes'));
await go(s, 'close');
check('one yes is not enough', (await has(s, '#priceLock')) === 1);
await go(s, 'checkin', true);
await go(s, 'close');
check(
  'two yeses open the estimate',
  (await has(s, '#priceLock')) === 0 && (await has(s, '[data-est]')) === 2 && PRICE.test(await words(s, '.v-opts'))
);
await s.screenshot({ path: '/tmp/shots/visit-close.png', fullPage: true });

// ---------- the table close, demo ----------
await s.evaluate(() => (window.TC_DEMO_MS = 400));
check('no table close while nothing is open', (await has(s, '[data-act=vtable]')) === 0);
await pickText(s, 'Only the price');
await s.waitForTimeout(120);
check('they pick an option first', (await words(s, '#stillOpen')).includes('Tap the option they pick first'));
await tap(s, '[data-act=vmine] >> nth=1');
await tap(s, '[data-act=vtable]');
const total = await s.evaluate(() => HH.options().find(o => o.id === HH.state().mine).total),
  most = Math.floor(total * 0.03);
check(
  'the most is 3% of the total',
  (await words(s, '#tableAsk')).includes('$' + most.toLocaleString('en-US')),
  await words(s, '#tableAsk')
);
await s.fill('#tcOff', String(most + 1));
await s.fill('#tcWhy', 'Two crews are open Thursday');
await tap(s, '[data-act=vtablesend]');
check(
  'more than the most is refused',
  (await words(s, '#tableAsk')).includes('The most this price can move is') && !(await s.evaluate(() => F.data.__tc))
);
await s.fill('#tcOff', '200');
await s.fill('#tcWhy', '');
await tap(s, '[data-act=vtablesend]');
check('a reason is needed', (await words(s, '#tableAsk')).includes('Say why it’s real'));
await s.fill('#tcWhy', 'Two crews are open Thursday');
await tap(s, '[data-act=vtablesend]');
check(
  'the price stays while they wait',
  (await has(s, '#tableWait')) === 1 && !(await words(s, '.v-opts')).includes('Manager’s price')
);
await s.waitForSelector('#tableYes');
const money2 = n => '$' + n.toLocaleString('en-US');
check(
  'then it moves, with the original shown',
  (await words(s, '[data-est].mine')).includes('Manager’s price' + money2(total - 200)) &&
    (await words(s, '[data-est].mine s')) === money2(total),
  await words(s, '[data-est].mine')
);
await tap(s, '[data-act=vmine] >> nth=0');
check(
  'switching options puts the price back',
  (await s.evaluate(() => F.data.__tc.status)) === 'dropped' && !(await words(s, '.v-opts')).includes('Manager’s price')
);
await go(s, 'objections');
check('no price can move in step 11', (await has(s, '[data-act=vtable]')) === 0);
await go(s, 'afteryes', true);
await pickText(s, 'Finish visit');
await s.waitForTimeout(400);
check(
  'the wrap-up has why they called and their pick',
  /Why they called\s*Replacement estimate/.test(await words(s, '#phone')) &&
    (await words(s, '#phone')).includes('Their pick')
);

// ---------- who sees what ----------
const w = await visit('sales', { sell_trades: ['water'] });
await fillDay(w, 'discovery');
await go(w, 'assessment');
await tap(w, '[data-act=varea][data-m=water]');
check(
  'approved for water: look, then test',
  (await words(w, '.ph-head h2')) === 'Look, then test' && (await words(w, '#phone')).includes('Hardness')
);
await tap(w, '.ph-foot [data-act=varea]');
await tap(w, '[data-act=varea][data-m=elec]');
check(
  'everything else: look only',
  (await words(w, '.ph-head h2')) === 'Look only' && (await words(w, '#areaLeave')).includes('an electrician')
);
const n = await visit('sales', { sell_trades: ['hvac'] });
await fillDay(n, 'discovery');
await go(n, 'assessment');
await tap(n, '[data-act=varea][data-m=water]');
check(
  'not approved for water: no test',
  (await words(n, '.ph-head h2')) === 'Look only' && !(await words(n, '#phone')).includes('Hardness')
);
await tap(n, '.ph-foot [data-act=varea]');
await tap(n, '[data-act=varea][data-m=hvac]');
check('sells heating and cooling: the heat load is there', (await words(n, '#areaParts')).includes('Heat load'));

const c = await visit('tech', { trade: 'hvac' });
check('a tune-up is suggested', (await words(c, '#leadPick .on')) === 'Tune-up');
check('12 steps on screen, the tune-up inside step 6', (await c.evaluate(() => visibleSteps().length)) === 12);
await fillDay(c, 'discovery');
await go(c, 'assessment');
await tap(c, '[data-act=varea][data-m=hvac]');
check(
  'heating and cooling: the full tune-up',
  (await words(c, '.ph-head h2')) === 'Full tune-up' && (await has(c, '#areaParts button')) >= 4
);
await tap(c, '#areaParts [data-act=vpart] >> nth=2');
check('its checks are there', (await words(c, '#phone')).includes('Temperature split'));
await tap(c, '.ph-foot [data-act=varea]');
await tap(c, '[data-act=varea][data-m=air]');
check(
  'ducts: a technician only looks',
  (await words(c, '.ph-head h2')) === 'Look only' && (await has(c, '#areaLeave')) === 0
);
await go(c, 'assessment', true);
await go(c, 'findings', true);
await go(c, 'options', true);
check(
  'repairs without a price, and a turnover',
  (await words(c, '#repairs')).includes('Replace blower run capacitor') &&
    !PRICE.test(await words(c, '.ph-body')) &&
    (await has(c, '#turnover')) === 1
);
await go(c, 'checkin', true);
await go(c, 'close');
check('repair prices after two yeses', PRICE.test(await words(c, '#todaysRepair')), await words(c, '#phone'));
const techText = await c.evaluate(() =>
  HH.options()
    .map(o => o.total)
    .filter(x => x && document.querySelector('#phone').textContent.includes(x.toLocaleString('en-US')))
);
check('never a replacement price', !techText.length && (await has(c, '[data-est]')) === 0, techText);
check('no table close for a technician', (await has(c, '[data-act=vtable]')) === 0);

const p = await visit('tech', { trade: 'plumbing' }, { width: 390, height: 844 });
await fillDay(p, 'discovery');
await go(p, 'assessment');
await tap(p, '[data-act=varea][data-m=hvac]');
check(
  'a plumber only looks at the system',
  (await words(p, '.ph-head h2')) === 'Look only' &&
    (await has(p, '#areaParts')) === 0 &&
    !(await words(p, '#phone')).includes('Compressor RLA')
);
await tap(p, '.ph-foot [data-act=varea]');
await tap(p, '[data-act=varea][data-m=plumb]');
check(
  'and writes down what they fixed in their own trade',
  (await words(p, '.ph-head h2')) === 'Your trade' && (await words(p, '#phone')).includes('What you found and fixed')
);
await go(p, 'assessment', true);
await go(p, 'options');
check(
  'no heating and cooling repairs for a plumber',
  (await words(p, '#repairs')).includes('No repair written down yet')
);
await tap(p, '[data-act=vrepairadd]');
await p.fill('#rpName', 'Replace <b>valve');
await tap(p, '[data-act=vrepairsave]');
await go(p, 'checkin', true);
await go(p, 'close');
await p.fill('[data-vprice]', '420');
await p.locator('[data-vprice]').blur();
await tap(p, '[data-act=vyes] >> nth=0');
check(
  'the price they typed is saved, the words escaped',
  (await p.evaluate(() => F.data.e_choice)).includes('$420') &&
    (await words(p, '#todaysRepair')).includes('Replace <b>valve'),
  await p.evaluate(() => F.data.e_choice)
);
check('fits a phone', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);

// ---------- the older templates ----------
const old = await open(FIELD, { init: () => localStorage.setItem('whcoach_role', '"tech"') });
await old.click('[data-act=openjob] >> nth=0');
await old.click('[data-act=start]');
await old.waitForTimeout(300);
check(
  'an older template shows none of it',
  !(await has(old, '#leadPick')) &&
    !(await old.evaluate(() => VISIT.active())) &&
    (await old.evaluate(() => visibleSteps().some(s => s.special === 'proposal')))
);

// ---------- the table close, signed in ----------
const me = JSON.stringify({
  id: 'a2',
  tenant_id: '11111111-0000-0000-0000-000000000001',
  team_id: 'aaaaaaaa-0000-0000-0000-00000000000a',
  full_name: 'Tess M.',
  email: 'tess@x.com',
  user_id: 'u',
  role: 'sales',
  trade: null,
  sell_trades: ['hvac'],
});
const g = await open(FIELD, {
  fake: './fake-supabase.js',
  init: `localStorage.setItem('fake_session', '{"access_token":"t"}'); localStorage.setItem('whcoach_role', '"sales"');
  window.__asks = []; window.__answer = { status: 'pending' };
  window.__rpc = Object.assign(window.__rpc || {}, { my_member: async () => ({ data: ${me}, error: null }),
    ask_table_close: async a => { window.__asks.push(a); return window.__no ? { data: null, error: window.__no } : { data: { id: 'tc1', status: 'pending' }, error: null }; },
    table_close_status: async () => ({ data: window.__answer, error: null }),
    withdraw_table_close: async a => { window.__asks.push({ back: a.p_id }); return { data: {}, error: null }; } });`,
});
const o1 = { id: '3', title: 'The whole-home bundle', total: 18200 };
const ask = no =>
  g.evaluate(
    async ([o, no]) => {
      window.__no = no;
      F.data.__tc = undefined;
      const said = await TABLECLOSE.ask(o, 500, 'Two crews are open Thursday');
      return { said, tc: { ...F.data.__tc }, off: TABLECLOSE.off(o) };
    },
    [o1, no]
  );
await g.evaluate(() => {
  P = visitSeed('sales');
  F = freshVisit({
    id: '7654321',
    real: true,
    track: 'sales',
    booked: 'New system estimate',
    home: 'Job 7654321',
    address: 'CA',
    time: '9:00 AM',
  });
});
const lost = await ask({ message: 'TypeError: Failed to fetch', code: '' });
check(
  'no signal: the price stays and no code words show',
  lost.tc.status === 'failed' && !lost.tc.note && lost.off === 0,
  lost
);
const refused = await ask({ message: 'more than the most a price can move', code: 'P0001' });
check(
  'the server can refuse, with its reason',
  refused.tc.status === 'failed' && refused.tc.note.startsWith('More than the most'),
  refused
);
const sent = await ask(null);
check('it goes to the server and waits', sent.tc.status === 'pending' && sent.off === 0, sent);
const row = await g.evaluate(() => window.__asks.pop());
check(
  'with the option, the price and the reason',
  row.p_option === o1.title && row.p_original === 18200 && row.p_off === 500 && row.p_reason.includes('crews'),
  row
);
await g.evaluate(() => (window.__answer = { status: 'approved', by: 'Marcus R.', decided_at: '2026-12-29T22:42:00Z' }));
await g.waitForFunction(() => F.data.__tc.status === 'approved', null, { timeout: 9000 });
check(
  'the approval counts for that option and price only',
  await g.evaluate(
    o =>
      TABLECLOSE.off(o) === 500 &&
      TABLECLOSE.off({ ...o, id: '2' }) === 0 &&
      TABLECLOSE.off({ ...o, total: 18000 }) === 0,
    o1
  )
);
await g.evaluate(() => TABLECLOSE.check({ id: '2', total: 15000 }));
check(
  'a switch takes it back on the server too',
  (await g.evaluate(() => window.__asks.pop().back)) === 'tc1' &&
    (await g.evaluate(() => F.data.__tc.status)) === 'dropped'
);
const quote = await g.evaluate(() => {
  Object.assign(F.data, { v_lead: 'replace', v_health: VISIT_HEALTH.yes });
  VISIT.sync();
  HH.bag('hvac').age = 16;
  HH.bag('hvac').tons = '3';
  return HH.options().map(o => o.priced);
});
check('a signed-in salesperson never sees sample prices', quote.length > 0 && quote.every(x => !x), quote);

// ---------- console ----------
const con = await open(CONSOLE, { size: { width: 1280, height: 1000 } });
const lib = await con.evaluate(() =>
  LIB.list
    .filter(x => x.visit)
    .map(x => [x.id, mainSteps(x).length, LIB.active[x.track] === x.id, publishChecks(x).problems.length])
);
check(
  'both templates are in the library, switched off',
  lib.length === 2 && lib.every(x => x[1] === 12 && !x[2] && !x[3]),
  lib
);
await con.evaluate(() => {
  setView('process');
  B = LIB.list.find(x => x.id === VISIT_IDS.tech);
  LIB.editing = B.id;
  V.sel = 'x_close';
  renderBuilder();
});
await con.waitForTimeout(150);
const build = await words(con, '#app');
check(
  'the technician copy prices repairs only',
  build.includes('Repair price for every check') && !build.includes('Replacement'),
  build.slice(0, 200)
);
check(
  'built-in answers keep their choices',
  (await has(con, '#ft-e_choice')) === 0 && (await has(con, '#ft-v_price_shown')) === 1
);
await con.evaluate(() => {
  LIB.list = LIB.list.filter(x => !x.visit);
  LIB.seen = [EXPERT_ID];
  libSave();
});
await con.reload();
await con.waitForTimeout(1000);
check('a library from before gets them once', (await con.evaluate(() => LIB.list.filter(x => x.visit).length)) === 2);
await con.evaluate(() => {
  LIB.list = LIB.list.filter(x => !x.visit);
  libSave();
});
await con.reload();
await con.waitForTimeout(1000);
check('and not again after they are deleted', (await con.evaluate(() => LIB.list.filter(x => x.visit).length)) === 0);

// lead cards in Admin
await con.evaluate(() => {
  setView('admin');
  ADM.tab = 'leads';
  renderAdmin();
});
await con.waitForSelector('[data-act=ldedit]');
check('Admin lists the cards', (await has(con, '[data-act=ldedit]')) === 8);
await con.screenshot({ path: '/tmp/shots/visit-leads.png', fullPage: true });
await tap(con, '[data-act=ldedit] >> nth=0');
await tap(con, '[data-act=ldon]');
await tap(con, '[data-act=lddone]');
await tap(con, '[data-act=ldmove][data-d="1"] >> nth=1');
await tap(con, '[data-act=ldsave]');
await con.waitForTimeout(150);
const cards = await con.evaluate(() => [
  LeadCards.list().length,
  LeadCards.get()
    .cards.map(x => x.id)
    .slice(1, 3)
    .join(),
  LADM.msg,
]);
check(
  'switch off, move and save',
  cards[0] === 7 && cards[1] === 'ins,duct' && cards[2].startsWith('Published'),
  cards
);

// the manager's answer, signed in
const mgr = await open(CONSOLE, {
  fake: './fake-supabase-console.js',
  size: { width: 1280, height: 1000 },
  init: `localStorage.setItem('fake_role', 'manager'); window.__said = [];
  window.__open = [{ id: 'tc1', who: 'Nora <b>B.', option: 'The whole-home bundle', original: 18200, off: 500, price: 17700, max: 546, reason: 'Two crews are open Thursday', status: 'pending', asked_at: new Date(Date.now() - 65000).toISOString() }];
  window.__rpc = { open_table_closes: async () => ({ data: window.__open, error: null }), answer_table_close: async a => { window.__said.push(a); if (window.__no) return { data: null, error: window.__no }; window.__open = []; return { data: {}, error: null }; } };`,
});
await mgr.evaluate(() => {
  setView('monitor');
  return TABLEREQ.load();
});
await mgr.waitForSelector('.tc-ask');
const card = await words(mgr, '#tableAsks');
check(
  'the request shows everything the manager needs',
  [
    'A price needs your answer',
    'Nora <b>B. is asking for $500 off',
    'Asked 1 minute ago',
    '$18,200',
    '$17,700',
    '$546',
    'Two crews are open Thursday',
  ].every(x => card.includes(x)),
  card
);
await mgr.screenshot({ path: '/tmp/shots/visit-approve.png', fullPage: true });
await mgr.evaluate(() => (window.__no = { message: 'you can’t answer your own request', code: 'P0001' }));
await tap(mgr, '[data-act=tcyes]');
check(
  'a refusal is shown and the request stays',
  (await words(mgr, '.tc-ask')).includes('You can’t answer your own request.')
);
await mgr.evaluate(() => (window.__no = null));
await tap(mgr, '[data-act=tcyes]');
check(
  'an approval is sent once and the card goes',
  (await has(mgr, '.tc-ask')) === 0 && (await mgr.evaluate(() => window.__said.pop())).p_approve === true
);
await mgr.evaluate(() => {
  window.__open = [
    {
      id: 'tc2',
      who: 'Nora B.',
      option: 'x',
      original: 1000,
      off: 10,
      price: 990,
      max: 30,
      reason: 'real',
      status: 'pending',
      asked_at: new Date().toISOString(),
    },
  ];
  return TABLEREQ.load();
});
await tap(mgr, '[data-act=tcno]');
check('keep the price sends a no', (await mgr.evaluate(() => window.__said.pop())).p_approve === false);

check('no page errors', !errors.length, errors);
console.log(`${passed} checks passed`);
console.log(fails.length ? 'FAILS:\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
