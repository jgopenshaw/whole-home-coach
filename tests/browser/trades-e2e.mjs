// 0.49.0: trades for each person.
//  - the role card for each trade, without a screen
//  - field app, demo: the picker in Settings, the card on the start screen, the bundle holding back other trades
//  - signed in: the person's own trades, kept for offline and with the visit; managers are not limited
//  - console: the Team page shows, picks and changes trades; pod leaders only look; never your own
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
async function startVisit(page) {
  await page.click('[data-act=openjob] >> nth=0');
  await page.waitForSelector('[data-act=start]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(400);
}
const goto = async (page, hh) => {
  await page.evaluate(hh => {
    F.idx = visibleSteps().findIndex(s => s.hh === hh);
    renderField();
  }, hh);
  await page.waitForTimeout(120);
};

/** Sets the whole home's answers: {section: answers}. Starts a new bundle. */
const home = (page, bags) =>
  page.evaluate(bags => {
    delete F.data.__hh;
    HH.home().sqft = 2000;
    HH.home().stories = '1';
    Object.entries(bags).forEach(([m, b]) => Object.assign(HH.bag(m), b));
    renderField();
  }, bags);
// an old system, thin attic, a dusty return, no drinking water system, no surge protector, an old tank
const OLD = {
  hvac: { sysType: 'ac', refrig: 'r410', tons: '3', age: '12' },
  ins: { type: 'bfg', d1: 6, d2: 6, d3: 6 },
  air: { fType: 'fiberglass', fCond: 'dirty', plenum: 'heavy', blower: 'dusty' },
  water: { hard: '1', soft: 'working', softAge: '3', ro: 'no' },
  elec: { brand: 'siemens', amps: '200', age: '5', surge: 'no' },
  wh: { type: 'gasTank', age: '9' },
};

const tap = async (page, sel) => {
  await page.click(sel);
  await page.waitForTimeout(80);
};
const words = async (page, sel) => ((await page.textContent(sel)) || '').replace(/\s+/g, ' ').trim();
const settings = async page => {
  await page.evaluate(() => setView('settings'));
  await page.waitForSelector('#demoTrades');
};
const brief = async page => {
  await page.click('[data-act=openjob] >> nth=0');
  await page.waitForSelector('[data-act=start]');
};

// ---------- the rules alone ----------
const f = await open(FIELD, { init: () => localStorage.setItem('whcoach_role', '"sales"') });
const r = await f.evaluate(() => {
  const rules = { repair_limit: 3000, limit_per: 'repair' },
    tech = trade => Trades.part(Trades.of({ role: 'tech', trade }), rules),
    sales = sell_trades => Trades.part(Trades.of({ role: 'sales', sell_trades }), rules);
  return {
    hvac: tech('hvac'),
    plumbing: tech('plumbing'),
    electrical: tech('electrical'),
    old: Trades.of({ role: 'tech' }),
    perTrade: Trades.part({ role: 'tech', trade: 'plumbing' }, { repair_limit: 2500, limit_per: 'trade' }).price,
    one: sales(['hvac']),
    two: sales(['insulation', 'hvac', 'roof']),
    water: sales(['water']),
    none: sales([]),
    all: sales(Object.keys(TRADES)),
    others: ['manager', 'admin', 'lead', 'csr', 'agent'].map(role =>
      Trades.of({ role, trade: 'hvac', sell_trades: ['water'] })
    ),
    air: [
      Trades.canSell({ role: 'sales', sells: ['hvac'] }, 'air'),
      Trades.canSell({ role: 'sales', sells: ['water'] }, 'air'),
    ],
    open: [Trades.canSell({ role: 'sales', sells: [] }, 'water'), Trades.canSell(null, 'water')],
  };
});
check(
  'technician card',
  r.hvac.title === 'Technician' &&
    r.hvac.check.includes('full tune-up') &&
    r.hvac.price === 'Heating and cooling repairs under $3,000',
  r.hvac
);
check(
  'plumber card',
  r.plumbing.title === 'Plumber' &&
    r.plumbing.check === 'A visual look at everything in the home' &&
    r.plumbing.price === 'Plumbing repairs under $3,000',
  r.plumbing
);
check(
  'electrician card',
  r.electrical.title === 'Electrician' && r.electrical.price === 'Electrical repairs under $3,000',
  r.electrical
);
check(
  'they all turn over replacements',
  [r.hvac, r.plumbing, r.electrical].every(
    x => x.over === 'Replacements, major projects, and anything in another trade'
  )
);
check('a technician with no trade is heating and cooling', r.old.trade === 'hvac', r.old);
check(
  'a limit for the whole visit says so',
  r.perTrade === 'Plumbing repairs under $2,500 in total for the visit',
  r.perTrade
);
check(
  'approved for one trade',
  r.one.price === 'Heating and cooling' &&
    r.one.over === 'Plumbing, water, electrical, and insulation sales, plus any repair or safety issue',
  r.one
);
check(
  'approved for two, unknown trades ignored',
  r.two.price === 'Heating and cooling, and insulation' && !r.two.check.includes('water test'),
  r.two
);
check('approved for water: the water test', r.water.check.endsWith('plus the water test'), r.water);
check(
  'nothing picked or everything picked: every trade',
  r.none.price === 'Every trade' && r.all.price === 'Every trade' && r.all.over === 'Any repair or safety issue',
  r
);
check(
  'nobody else has trades',
  r.others.every(x => x === null),
  r.others
);
check('ducts belong to heating and cooling', r.air[0] && !r.air[1], r.air);
check('nothing picked: nothing held back', r.open.every(Boolean), r.open);

// ---------- demo: a salesperson ----------
const read = page =>
  page.evaluate(() => {
    const b = HH.bundle();
    return {
      total: b.total,
      adds: b.adds,
      tier: b.tier,
      canFree: b.canFree,
      base: b.base && b.base.id,
      picked: b.picked && b.picked.id,
      on: b.items.filter(i => i.on).map(i => i.p),
      held: b.items.filter(i => i.held).map(i => i.p + ':' + i.price),
    };
  });
const pickSells = async (page, l) => {
  await settings(page);
  for (const t of ['hvac', 'plumbing', 'water', 'electrical', 'insulation']) {
    if ((await page.isChecked(`[name=dsell][value=${t}]`)) !== l.includes(t))
      await tap(page, `[name=dsell][value=${t}]`);
  }
};
await brief(f);
check('demo, nothing picked: every trade', (await words(f, '#myPart')).includes('Every trade'));
await f.evaluate(() => setView('today'));
await pickSells(f, ['hvac', 'insulation']);
await f.evaluate(() => setView('today'));
await brief(f);
const card = await words(f, '#myPart');
check(
  'demo: the card names what they can price',
  card.includes('You priceHeating and cooling, and insulation') &&
    card.includes('Salesperson') &&
    card.includes('Plumbing, water, and electrical sales'),
  card
);
await f.locator('#myPart').scrollIntoViewIfNeeded();
await f.screenshot({ path: '/tmp/shots/trades-start-sales.png' });
await f.click('[data-act=start]');
await f.waitForTimeout(400);
await goto(f, 'bundle');
await home(f, { ...OLD, water: { hard: '25', soft: 'none', ro: 'no' } });
let b = await read(f);
check(
  'the bundle holds back water heater and water, with no price',
  b.held.join() === 'wh:null,wt:null' && b.on.join() === 'sys,ins',
  b
);
check('they are not in the total or the tiers', b.total === 17000 && b.adds === 1 && b.tier === 1, b);
let held = await words(f, '#hhHeld');
check(
  'and are listed for another salesperson, with the reason',
  held.includes('9 years old') &&
    held.includes('Approved for plumbing') &&
    held.includes('Approved for water') &&
    !held.includes('$'),
  held
);
check(
  'with no Add button',
  (await f.locator('#hhHeld button').count()) === 0 && (await f.locator('[data-hh=bitem][data-k=wh]').count()) === 0
);
await f.screenshot({ path: '/tmp/shots/trades-bundle.png', fullPage: true });
await f.evaluate(() => document.querySelector('#hhHeld').scrollIntoView({ block: 'center' }));
await f.screenshot({ path: '/tmp/shots/trades-bundle-held.png' });
await tap(f, '[data-hh=est]');
check('the estimate leaves them out', !(await words(f, '.hh-est')).includes('water heater'), await words(f, '.hh-est'));
await tap(f, '[data-hh=estback]');
// they called about a trade this person can't sell
await home(f, OLD);
await goto(f, 'bundle');
await tap(f, '[data-hh=base][data-k=wh]');
b = await read(f);
const call = await words(f, '#hhHeldCall');
check(
  'called about a water heater: turned over',
  call.includes('Turn this job over') &&
    call.includes('Someone approved for plumbing prices it') &&
    !call.includes('$'),
  call
);
check('the button stays picked', (await f.getAttribute('[data-hh=base][data-k=wh]', 'aria-pressed')) === 'true');
check('it is listed once', (await f.locator('#hhHeld').count()) === 0);
check(
  'the rest is still priced, and starts from the system',
  b.total === 17000 && b.base === 'sys' && b.picked === null && b.adds === 1,
  b
);
await f.evaluate(() => document.querySelector('#hhHeldCall').scrollIntoView({ block: 'center' }));
await f.screenshot({ path: '/tmp/shots/trades-turned-over.png' });
// a visit in progress keeps its trades
await settings(f);
await f.click('[name=dsell][value=plumbing]');
await f.waitForTimeout(100);
check(
  'no change during a visit',
  (await f.evaluate(() => Trades.mine().sells.join())) === 'hvac,insulation' &&
    !(await f.isChecked('[name=dsell][value=plumbing]'))
);
await f.evaluate(() => Trades.setDemo({ sell_trades: ['water'] }));
check(
  'the visit keeps the trades it started with',
  (await f.evaluate(() => Trades.onVisit().sells.join())) === 'hvac,insulation'
);
await f.reload();
await f.waitForTimeout(1200);
check(
  'also after the app restarts',
  (await f.evaluate(() => Trades.onVisit().sells.join())) === 'hvac,insulation' &&
    (await f.evaluate(() => Trades.mine().sells.join())) === 'water'
);

// one project they can sell, with the job itself turned over, is a regular price: no free bonus
const solo = await open(FIELD, {
  init: () => {
    localStorage.setItem('whcoach_role', '"sales"');
    localStorage.setItem('whcoach_demo_trades', '{"sell_trades":["insulation"]}');
  },
});
await startVisit(solo);
await goto(solo, 'bundle');
await home(solo, OLD);
b = await read(solo);
check(
  'only insulation: priced alone, no tier',
  b.total === 4000 && b.adds === 0 && b.tier === 0 && b.base === 'ins',
  b
);
await tap(solo, '[data-hh=base][data-k=duct]');
b = await read(solo);
check(
  'called about ducts: turned over, never given away',
  b.total === 4000 && b.tier === 0 && !b.canFree && (await solo.locator('#hhHeldCall').count()) === 1,
  b
);
await solo.evaluate(() => Object.assign(F.person, { sells: ['water'] }));
await solo.evaluate(() => renderField());
b = await read(solo);
check(
  'nothing they can sell is needed: an empty bundle, no error',
  b.total === 0 && b.tier === 0 && b.on.length === 0 && (await solo.isDisabled('[data-hh=est]')),
  b
);

// ---------- demo: a technician ----------
const t = await open(FIELD);
await settings(t);
check('demo technician starts as heating and cooling', await t.isChecked('[name=dtrade][value=hvac]'));
await tap(t, '[name=dtrade][value=plumbing]');
await t.locator('#demoTrades').scrollIntoViewIfNeeded();
await t.screenshot({ path: '/tmp/shots/trades-demo-picker.png' });
await t.evaluate(() => setView('today'));
await brief(t);
const plumber = await words(t, '#myPart');
check(
  'plumber on the start screen',
  plumber.includes('Plumber') && plumber.includes('Plumbing repairs under $3,000'),
  plumber
);
await t.locator('#myPart').scrollIntoViewIfNeeded();
await t.screenshot({ path: '/tmp/shots/trades-start-plumber.png' });
await t.evaluate(() => TurnoverRules.use(Object.assign({}, TurnoverRules.get(), { repair_limit: 1500 }), 'local'));
await t.evaluate(() => renderField());
check('the card follows the repair limit in Admin', (await words(t, '#myPart')).includes('under $1,500'));

// ---------- signed in, field app ----------
const meRow = x => ({
  id: '00000000-0000-0000-0000-0000000000a2',
  tenant_id: '11111111-0000-0000-0000-000000000001',
  team_id: 'aaaaaaaa-0000-0000-0000-00000000000a',
  full_name: 'Tess M.',
  email: 'tess@x.com',
  user_id: 'u',
  trade: null,
  sell_trades: [],
  ...x,
});
const signedIn = x =>
  open(FIELD, {
    fake: './fake-supabase.js',
    init: `localStorage.setItem('fake_session', '{"access_token":"t"}'); localStorage.setItem('whcoach_role', '"sales"');
  window.__rpc = Object.assign(window.__rpc || {}, { my_member: async () => navigator.onLine ? ({ data: ${JSON.stringify(meRow(x))}, error: null }) : ({ data: null, error: { message: 'offline' } }) });`,
  });
const s = await signedIn({ role: 'sales', sell_trades: ['hvac'] });
check('signed in: their own trades', (await s.evaluate(() => Trades.mine().sells.join())) === 'hvac');
await s.evaluate(() => setView('settings'));
await s.waitForTimeout(200);
check(
  'Settings shows them, with nothing to change',
  (await words(s, '#app')).includes('Can sellHeating and cooling') && (await s.locator('#demoTrades').count()) === 0
);
await s.evaluate(() => {
  F = freshVisit({
    id: '1234567',
    real: true,
    track: 'sales',
    booked: 'Estimate',
    home: 'Job 1234567',
    address: 'CA',
    time: '9:00 AM',
  });
  setView('visit');
  F.consent = 'no';
  renderField();
  ACT.start();
});
await s.waitForTimeout(500);
const savedPerson = await s.evaluate(() => {
  VS.capture(true);
  return { person: F.person, t0: !!F.t0 };
});
await s.waitForTimeout(700);
const row = await s.evaluate(() =>
  window.__sb.writes
    .filter(w => w.table === 'interactions')
    .flatMap(w => w.rows)
    .pop()
);
check(
  'the trades are saved with the visit',
  savedPerson.person.sells.join() === 'hvac' && row && row.field_data.person.sells.join() === 'hvac',
  row && row.field_data.person
);
const cached = await s.evaluate(async () => {
  const kept = Object.keys(localStorage).filter(k =>
    (localStorage.getItem(k) || '').includes('"sell_trades":["hvac"]')
  );
  return kept.length;
});
check('and kept on the device for offline', cached > 0, cached);
await s.context().setOffline(false);
const mgr = await signedIn({ role: 'manager' });
check(
  'a manager is not limited',
  (await mgr.evaluate(() => Trades.mine())) === null &&
    (await mgr.evaluate(() => Trades.canSell(Trades.mine(), 'water')))
);
await mgr.evaluate(() => {
  F = freshVisit({
    id: '1234567',
    real: true,
    track: 'sales',
    booked: 'Estimate',
    home: 'Job 1234567',
    address: 'CA',
    time: '9:00 AM',
  });
  setView('visit');
});
await mgr.waitForTimeout(200);
check(
  'and sees no role card',
  (await mgr.locator('[data-act=start]').count()) === 1 && (await mgr.locator('#myPart').count()) === 0
);

// ---------- console: Team ----------
const people = `[
  { id: 'm-lead', team_id: 'pod-a', role: ROLE, full_name: 'Marcus R.', email: 'marcus@example.com', user_id: 'u', active: true, sell_trades: [], trade: null },
  { id: 'p1', team_id: 'pod-a', role: 'tech', full_name: 'Dylan R.', email: 'dylan@example.com', user_id: 'u2', active: true, trade: 'hvac', sell_trades: [] },
  { id: 'p2', team_id: 'pod-a', role: 'tech', full_name: 'Sam P.', email: 'sam@example.com', user_id: 'u3', active: true, trade: 'plumbing', sell_trades: [] },
  { id: 'p3', team_id: 'pod-a', role: 'sales', full_name: 'Tess M.', email: 'tess@example.com', user_id: 'u4', active: true, trade: null, sell_trades: ['hvac', 'insulation'] },
  { id: 'p4', team_id: 'pod-a', role: 'sales', full_name: 'Luis <b>V.', email: 'luis@example.com', user_id: 'u5', active: true, trade: null, sell_trades: [] },
  { id: 'p5', team_id: 'pod-a', role: 'sales', full_name: 'Nora B.', email: 'nora@example.com', user_id: null, active: false, trade: null, sell_trades: [] },
  { id: 'p6', team_id: 'pod-a', role: 'csr', full_name: 'Cam S.', email: 'cam@example.com', user_id: null, active: true, trade: null, sell_trades: [] }]`;
const team = async role => {
  const page = await open(CONSOLE, {
    fake: './fake-supabase-console.js',
    size: { width: 1280, height: 1000 },
    init: `localStorage.setItem('fake_role', '${role}'); window.__set = [];
      window.__rows = { members: ${people.replace('ROLE', `'${role}'`)} };
      window.__rpc = { set_member_trades: async a => { window.__set.push(a); if (window.__down) return { data: null, error: { message: 'connection lost' } };
        const m = window.__rows.members.find(x => x.id === a.p_member); if (a.p_trade) m.trade = a.p_trade; else m.sell_trades = a.p_sell; return { data: {}, error: null }; } };`,
  });
  await page.evaluate(() => setView('team'));
  await page.waitForSelector('.rtable');
  return page;
};
const a = await team('admin');
const table = await words(a, '#app');
check(
  'Team shows the trades',
  table.includes('Plumbing') && table.includes('Insulation') && table.includes('Not picked yet'),
  table
);
check(
  'and asks the admin to fill in the rest, people switched off left out',
  (await words(a, '#tradesWaiting')).startsWith('1 salesperson has no trades picked yet'),
  await words(a, '#tradesWaiting')
);
check(
  'nobody changes their own, or someone without trades',
  (await a.locator('[data-act=tradesedit]').count()) === 5 &&
    (await a.locator('[data-act=tradesedit][data-id=m-lead],[data-act=tradesedit][data-id=p6]').count()) === 0
);
check('names are escaped', (await a.locator('.rtable b').count()) === 0);
await a.screenshot({ path: '/tmp/shots/trades-team.png', fullPage: true });
await tap(a, '[data-act=tradesedit][data-id=p4]');
check('no empty message box', !(await a.isVisible('#tradesErr')));
await tap(a, '[data-act=tradessave]');
check(
  'a salesperson needs at least one',
  (await a.isVisible('#tradesErr')) && (await a.evaluate(() => window.__set.length)) === 0
);
await a.check('#tradesForm [value=hvac]');
await a.check('#tradesForm [value=water]');
await a.evaluate(() => (window.__down = true));
await tap(a, '[data-act=tradessave]');
check(
  'a failed save says so and keeps the picks',
  (await words(a, '#tradesErr')).includes('connection lost') && (await a.isChecked('#tradesForm [value=water]'))
);
await a.evaluate(() => {
  window.__down = false;
  document.querySelector('#tradesErr').hidden = true;
});
await a.screenshot({ path: '/tmp/shots/trades-pick-sales.png' });
await tap(a, '[data-act=tradessave]');
await a.waitForSelector('.rtable');
const sent = await a.evaluate(() => window.__set.pop());
check(
  'saves through set_member_trades',
  sent.p_member === 'p4' && sent.p_trade === null && sent.p_sell.join() === 'hvac,water',
  sent
);
check('then nobody is waiting', (await a.locator('#tradesWaiting').count()) === 0);
await tap(a, '[data-act=tradesedit][data-id=p2]');
check(
  'a technician has one trade, already picked',
  (await a.locator('#tradesForm [type=radio]').count()) === 3 && (await a.isChecked('#tradesForm [value=plumbing]'))
);
await a.screenshot({ path: '/tmp/shots/trades-pick-tech.png' });
await tap(a, '[data-act=tradescancel]');
check(
  'Cancel changes nothing',
  (await a.locator('.rtable').count()) > 0 && (await a.evaluate(() => window.__set.length)) === 1
);
await tap(a, '[data-act=tradesedit][data-id=p2]');
await a.check('#tradesForm [value=electrical]');
await tap(a, '[data-act=tradessave]');
await a.waitForSelector('.rtable');
const techSent = await a.evaluate(() => window.__set.pop());
check('a technician: one trade', techSent.p_trade === 'electrical' && techSent.p_sell === null, techSent);
const mg = await team('manager');
check('managers can too', (await mg.locator('[data-act=tradesedit]').count()) === 5);
const ld = await team('lead');
check(
  'pod leaders look only',
  (await ld.locator('[data-act=tradesedit]').count()) === 0 &&
    (await words(ld, '#app')).includes('Plumbing') &&
    (await ld.locator('#tradesWaiting').count()) === 0
);
await ld.evaluate(() => {
  RECS.tradesFor = 'p4';
  renderTeam();
});
check('and cannot open the form', (await ld.locator('#tradesForm').count()) === 0);

check('no page errors', !errors.length, errors);
console.log(`${passed} checks passed`);
console.log(fails.length ? 'FAILS:\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
