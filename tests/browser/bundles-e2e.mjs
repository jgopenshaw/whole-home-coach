// 0.48.0: bundles, free bonuses, the estimate and rebates.
//  - the tier rules (Bundles.tiersFor) and the estimate's money, without a screen
//  - field app, demo: the base job, projects from the findings, picking a bonus, the free base job, the estimate
//  - console, demo: Admin > Bundles and bonuses edits, checks what is typed, previews the tiers; old prices carry over
//  - signed in: the company's setup loads and is kept for offline, no sample prices, managers save, pod leaders only read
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
/** The bundle in a few words: tier, free items, total. */
const read = page =>
  page.evaluate(() => {
    const b = HH.bundle();
    return {
      tier: b.tier,
      adds: b.adds,
      total: b.total,
      canFree: b.canFree,
      free: b.given.map(g => g.name + ':' + g.value),
      on: b.items.filter(i => i.on).map(i => i.p),
      rec: b.items.filter(i => i.rec).map(i => i.p),
      skipped: b.skipped.map(x => x.name + ': ' + x.why),
    };
  });
const tap = async (page, sel) => {
  await page.click(sel);
  await page.waitForTimeout(80);
};
const text = async page => (await page.textContent('.ph-body')).replace(/\s+/g, ' ');
// an old system, thin attic, a dusty return, no drinking water system, no surge protector, an old tank
const OLD = {
  hvac: { sysType: 'ac', refrig: 'r410', tons: '3', age: '12' },
  ins: { type: 'bfg', d1: 6, d2: 6, d3: 6 },
  air: { fType: 'fiberglass', fCond: 'dirty', plenum: 'heavy', blower: 'dusty' },
  water: { hard: '1', soft: 'working', softAge: '3', ro: 'no' },
  elec: { brand: 'siemens', amps: '200', age: '5', surge: 'no' },
  wh: { type: 'gasTank', age: '9' },
};
const but = more => Object.fromEntries(Object.entries({ ...OLD, ...more }).filter(([, v]) => v));

// ---------- the rules alone ----------
const f = await open(FIELD, { init: () => localStorage.setItem('whcoach_role', '"sales"') });
const rules = await f.evaluate(() => {
  const s = Bundles.norm(null),
    run = (o, setup = s) =>
      Bundles.tiersFor(setup, {
        base: 'wh',
        basePrice: 3200,
        projects: ['wh'],
        need: () => 'yes',
        systems: () => 1,
        ...o,
      });
  const names = r => r.given.map(g => g.name).join('|');
  const noGive = JSON.parse(JSON.stringify(s));
  noGive.projects.find(p => p.id === 'duct').giveaway = false;
  const noCount = JSON.parse(JSON.stringify(s));
  noCount.projects.find(p => p.id === 'ins').counts = false;
  const duct = { base: 'duct', basePrice: 900, projects: ['duct', 'sys', 'ins'] };
  const m = (x, setup = s) => Bundles.money(setup, { total: 16000, rebates: [], ...x });
  const apr = JSON.parse(JSON.stringify(s));
  apr.finance.apr = 12;
  return {
    alone: run({}),
    one: names(run({ projects: ['wh', 'ins'] })),
    two: names(run({ projects: ['wh', 'ins', 'wt'] })),
    pick: names(run({ projects: ['wh', 'ins', 'wt'], pick: { '2A': 'b_water' } })),
    best: names(run({ projects: ['wh', 'ins', 'wt'], need: x => (x === 'dust' ? 'unknown' : 'yes') })),
    noDust: run({ projects: ['wh', 'ins', 'wt'], need: x => (x === 'dust' ? 'no' : 'yes') }).given[1],
    paidDuct: names(run({ projects: ['wh', 'ins', 'duct'] })),
    three: names(run({ projects: ['wh', 'ins', 'wt', 'sys'] })),
    five: run({ projects: ['wh', 'ins', 'wt', 'sys', 'duct'] }).tier,
    given: names(run({ ...duct, free: true })),
    notAllowed: run({ ...duct, free: true }, noGive),
    instead: run(duct).insteadValue,
    tooEarly: run({ base: 'duct', basePrice: 900, projects: ['duct'], free: true }).free,
    noCount: run({ projects: ['wh', 'ins'] }, noCount).tier,
    perSystem: run({ projects: ['wh', 'ins'], systems: () => 2 }).given[0].value,
    next: run({ projects: ['wh', 'ins'] }).next,
    money: [m({}), m({ rebates: [{ amount: 500, how: 'before' }] }), m({ rebates: [{ amount: 500, how: 'check' }] })],
    credit: m({ paid: 900, rebates: [{ amount: 500, how: 'before' }] }),
    over: m({ paid: 99999, rebates: [{ amount: 99999, how: 'before' }] }),
    apr: m({}, apr).monthly,
  };
});
check('nothing added: no tier, no bonus', rules.alone.tier === 0 && !rules.alone.given.length, rules.alone);
check('one added: tier 1', rules.one === 'Air filtration upgrade', rules.one);
check(
  'two added: tier 1 stays, one pick from the choice',
  rules.two === 'Air filtration upgrade|Duct cleaning',
  rules.two
);
check('their pick wins over the suggestion', rules.pick === 'Air filtration upgrade|Drinking water system', rules.pick);
check('the suggestion is the one the findings support', rules.best.endsWith('Drinking water system'), rules.best);
check(
  'a choice with one bonus left is simply included',
  !rules.noDust.choice && rules.noDust.id === 'b_water',
  rules.noDust
);
check(
  'a bonus they are paying for is not offered',
  rules.paidDuct === 'Air filtration upgrade|Drinking water system',
  rules.paidDuct
);
check('three added: every bonus on its own is included', rules.three.split('|').length === 4, rules.three);
check('more projects than tiers: stays at the top tier', rules.five === 3, rules.five);
check('free base job takes the tier it reached', rules.given === 'Air filtration upgrade|Duct cleaning', rules.given);
check(
  'not allowed: the base job stays paid and another bonus fills the tier',
  !rules.notAllowed.free && rules.notAllowed.given.map(g => g.id).join() === 'b_filter,b_water',
  rules.notAllowed
);
check('the rep sees what the free base job replaces', rules.instead === 600, rules.instead);
check('no free base job before a project is added', rules.tooEarly === false);
check('a project that does not count earns no tier', rules.noCount === 0);
check('a bonus per system is worth it for each system', rules.perSystem === 1600, rules.perSystem);
check('one more project: what it would unlock', rules.next.gain.length === 1 && rules.next.value === 900, rules.next);
const [plain, before, byCheck] = rules.money;
check('no rebate: the whole total', plain.left === 16000 && Math.round(plain.monthly) === 267, plain);
check(
  'paid to the company: comes off before payment',
  before.left === 15500 && Math.round(before.monthly) === 258,
  before
);
check(
  'by check: they pay it all, and see the cost after',
  byCheck.left === 16000 && Math.round(byCheck.monthly) === 267 && byCheck.after === 15500,
  byCheck
);
check(
  'credit for what they already paid',
  rules.credit.left === 14600 && Math.round(rules.credit.monthly) === 243,
  rules.credit
);
check('never below zero', rules.over.left === 0 && rules.over.monthly === 0, rules.over);
check('a real APR is worked into the payment', Math.round(rules.apr) === 356, rules.apr);

// ---------- field app, demo ----------
await startVisit(f);
await home(f, OLD);
await goto(f, 'bundle');
let b = await read(f);
check('no reason for the call: starts from the system', b.on[0] === 'sys' && b.rec.includes('wh'), b);
check('something they could get free is not added for them', b.rec.includes('duct') && !b.on.includes('duct'), b);

// a water heater call with nothing added
await tap(f, '[data-hh=base][data-k=wh]');
for (const p of ['sys', 'ins']) await tap(f, `[data-hh=bitem][data-k^=${p}][aria-pressed=true]`);
b = await read(f);
check(
  'water heater call, nothing added: regular price, no bonus',
  b.total === 3200 && b.tier === 0 && !b.free.length,
  b
);
let t = await text(f);
check('it says so', t.includes('No tier yet') && t.includes('Regular price'), t.slice(0, 800));
check('the base job has no button to take it out', !(await f.locator('[data-hh=bitem][data-k=wh]').count()));
await tap(f, '[data-hh=bitem][data-k=ins]');
b = await read(f);
check(
  'water heater and insulation: tier 1',
  b.tier === 1 && b.total === 7200 && b.free.join() === 'Air filtration upgrade:800',
  b
);
check(
  'what the next project unlocks',
  (await text(f)).includes('They would also get their choice of duct cleaning or drinking water system'),
  await text(f)
);
t = await text(f);
check(
  'the coaching line: no pressure to add it today',
  t.includes("There's no rush: it stays open as long as the estimate, 30 days.") &&
    !t.includes('Because we found it today'),
  t.slice(0, 900)
);
await tap(f, '[data-hh=bitem][data-k^=sys]');
check('two added: they pick one', (await f.locator('[data-hh=pickbonus]').count()) === 2);
await f.screenshot({ path: '/tmp/shots/bundle-pick.png', fullPage: true });
await tap(f, '[data-hh=pickbonus][data-o=b_water]');
b = await read(f);
check('their pick is kept', b.free.includes('Drinking water system:600') && !b.free.some(x => /Duct/.test(x)), b);
await tap(f, '[data-hh=bitem][data-k=duct]');
b = await read(f);
check(
  'paying for duct cleaning: not offered free too',
  b.on.includes('duct') && b.skipped.includes('Duct cleaning: already in the bundle') && b.tier === 3,
  b
);
const small = await f
  .locator('.ph-body [data-hh]:visible:not(.chips *)')
  .evaluateAll(l => l.filter(x => x.getBoundingClientRect().height < 52).map(x => x.textContent));
check('tap targets are at least 52 px', !small.length, small);

// a duct cleaning call: a system and insulation added, duct cleaning given away
await home(f, OLD);
await goto(f, 'bundle');
await tap(f, '[data-hh=base][data-k=duct]');
await tap(f, '[data-hh=bitem][data-k=wh]');
b = await read(f);
check('duct call, two added', b.tier === 2 && b.canFree && b.total === 17900 && b.free.length === 2, b);
check(
  'the rep sees both values',
  (await text(f)).includes('takes the place of the drinking water system ($600 value)'),
  await text(f)
);
await tap(f, '[data-hh=give]');
b = await read(f);
check(
  'given away: $0, tier 1 bonus stays, takes the tier 2 spot',
  b.total === 17000 && b.free.join() === 'Air filtration upgrade:800,Duct cleaning:900',
  b
);
await f.screenshot({ path: '/tmp/shots/bundle-duct.png', fullPage: true });
await f.evaluate(() => {
  const s = Bundles.norm(null);
  s.projects.find(p => p.id === 'duct').giveaway = false;
  Bundles.useLocal(s);
});
b = await read(f);
check(
  'Admin does not allow it: back to its price, with another tier 2 bonus',
  b.total === 17900 && !b.canFree && b.free.join() === 'Air filtration upgrade:800,Drinking water system:600',
  b
);
await f.evaluate(() => Bundles.useLocal(null));

// Healthy is never suggested; what was not checked may be added but is not suggested
await home(f, but({ wh: { type: 'gasTank', age: '2' }, ins: null }));
await goto(f, 'bundle');
b = await read(f);
check(
  'a Healthy water heater is not suggested and cannot be added',
  !b.rec.includes('wh') && !(await f.locator('[data-hh=bitem][data-k=wh]').count()),
  b
);
check('it says why', (await text(f)).includes('high-efficiency water heater (Healthy)'), await text(f));
check(
  'not inspected: can be added, not suggested',
  !b.rec.includes('ins') && (await f.locator('[data-hh=bitem][data-k=ins]').count()) === 1,
  b
);
await tap(f, '[data-hh=base][data-k=wh]');
check('what they called about is always in the bundle', (await read(f)).on.includes('wh'));
// a bonus the home does not need
await home(
  f,
  but({ air: { fType: 'm11', fCond: 'clean', plenum: 'clean', blower: 'clean' }, elec: { ...OLD.elec, surge: 'yes' } })
);
b = await read(f);
check(
  'bonuses they do not need are not offered',
  b.tier === 2 &&
    b.free.join() === 'Drinking water system:600' &&
    b.skipped.includes('Air filtration upgrade: not needed here'),
  b
);

// two systems: one project, one tier; the base system can be one of them
const two = await f.evaluate(() => {
  HH.units().push({ id: 'u2', name: 'Upstairs' });
  Object.assign(HH.bag('hvac', 1), { sysType: 'ac', refrig: 'r410', tons: '3', age: '14' });
  F.data.__hh.base = 'wh';
  const b = HH.bundle();
  return { adds: b.adds, sys: b.items.filter(i => i.p === 'sys' && i.on).length };
});
check('two systems count as one project', two.sys === 2 && two.adds === 2, two);

// the estimate
await home(f, OLD);
await goto(f, 'bundle');
await tap(f, '[data-hh=base][data-k=duct]');
await tap(f, '[data-hh=bitem][data-k=wh]');
await tap(f, '[data-hh=give]');
await tap(f, '[data-hh=est]');
t = await text(f);
const until = await f.evaluate(() =>
  new Date(Date.now() + 30 * 864e5).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
);
check('estimate: good for 30 days', t.includes('Good until ' + until), t.slice(0, 600));
check(
  'estimate: prices, free items with their value, total, payment and terms',
  [
    'Total$17,000',
    'Duct cleaning, $900 valueFree',
    'Air filtration upgrade, $800 valueFree',
    '$283 a month',
    '0% for 60 months, on the $17,000',
  ].every(x => t.includes(x)),
  t
);
await tap(f, '[data-hh=rebate][data-k=r_before]');
t = await text(f);
check(
  'estimate: a rebate paid to us comes off first',
  t.includes('Left to pay$16,500') && t.includes('$275 a month'),
  t
);
await f.fill('[data-hhe=paid]', '900');
await f.press('[data-hhe=paid]', 'Tab');
await f.waitForTimeout(100);
t = await text(f);
check(
  'estimate: credit for the duct cleaning they paid for',
  t.includes('Left to pay$15,600') && t.includes('$260 a month'),
  t
);
await f.screenshot({ path: '/tmp/shots/estimate-before.png', fullPage: true });
await tap(f, '[data-hh=unrebate]');
await f.fill('[data-hhe=paid]', '');
await f.press('[data-hhe=paid]', 'Tab');
await f.waitForTimeout(100);
await tap(f, '[data-hh=rebate][data-k=r_check]');
t = await text(f);
check(
  'estimate: a rebate by check comes back later and leaves the payment alone',
  t.includes('Left to pay$17,000') &&
    t.includes('$283 a month') &&
    t.includes('Coming back to you later') &&
    t.includes('Your cost after the rebate$16,500'),
  t
);
await f.fill('[data-hhe=rebate]', '750');
await f.press('[data-hhe=rebate]', 'Tab');
await f.waitForTimeout(100);
check(
  'estimate: the amount can change for this home',
  (await text(f)).includes('after the rebate$16,250'),
  await text(f)
);
await f.screenshot({ path: '/tmp/shots/estimate-check.png', fullPage: true });
// a price change in Admin after they saw it
await f.evaluate(() => {
  const s = Bundles.norm(null);
  Object.keys(s.sys).forEach(k => (s.sys[k] = 99999));
  s.bonuses = [];
  s.finance.label = 'New terms';
  Bundles.useLocal(s);
});
t = await text(f);
check(
  'a price change in Admin leaves the estimate they saw alone',
  t.includes('Total$17,000') && !t.includes('New terms') && t.includes('Air filtration upgrade'),
  t
);
await tap(f, '[data-hh=estback]');
check(
  'and the bundle behind it',
  (await read(f)).total === 17000 && (await text(f)).includes('good until ' + until),
  await read(f)
);
await f.evaluate(() => (F.data.__hh.est.until = Date.now() - 1));
await f.evaluate(() => renderField());
check("once it runs out, today's prices apply", (await read(f)).total > 99999, await read(f));
await f.evaluate(() => Bundles.useLocal(null));
await home(f, OLD);
await tap(f, '[data-hh=base][data-k=duct]');
await tap(f, '[data-hh=est]');
await tap(f, '[data-hh=estback]');
await tap(f, '[data-hh=base][data-k=wh]');
b = await read(f);
check('changing the base job lets go of the old one', b.on.includes('wh') && !b.on.includes('duct'), b);
const phone = await open(FIELD, {
  size: { width: 390, height: 844 },
  init: () => localStorage.setItem('whcoach_role', '"sales"'),
});
await startVisit(phone);
await home(phone, OLD);
await goto(phone, 'bundle');
await tap(phone, '[data-hh=base][data-k=duct]');
await tap(phone, '[data-hh=give]');
const wide = () => phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const w1 = await wide();
await phone.screenshot({ path: '/tmp/shots/bundle-phone.png', fullPage: true });
await tap(phone, '[data-hh=est]');
await tap(phone, '[data-hh=rebate][data-k=r_check]');
check('phone: nothing runs off the side', w1 <= 0 && (await wide()) <= 0, w1);
await phone.screenshot({ path: '/tmp/shots/estimate-phone.png', fullPage: true });

// ---------- console, demo ----------
const c = await open(CONSOLE, { size: { width: 1366, height: 950 } });
const openTab = async p => {
  await p.click('#tab-admin');
  await p.waitForTimeout(400);
  await p.click('[data-act=admtab][data-v=bundles]');
  await p.waitForTimeout(400);
};
await openTab(c);
await c.screenshot({ path: '/tmp/shots/bundles-admin.png', fullPage: true });
const body = async p => (await p.textContent('#admBody')).replace(/\s+/g, ' ');
t = await body(c);
check(
  'Admin: projects, tiers and what the homeowner gets',
  t.includes('Whole-home water treatment') &&
    t.includes('One added project: air filtration upgrade.') &&
    t.includes('Two: all of that, plus their choice of duct cleaning or drinking water system.'),
  t.slice(0, 1500)
);
check('Admin: warns when a tier can give nothing', t.includes('tier 1 gives them nothing'));
check(
  'Save is off until something changes',
  (await c.isDisabled('[data-act=busave]')) && !(await c.isVisible('#badmDirty'))
);
await c.click('[data-act=buedit][data-id=wh]');
await c.fill('[data-bu="projects.2.amount"]', '');
await c.click('[data-act=busave]');
check(
  'an empty price is turned away in plain words',
  (await c.textContent('#badmMsg')).includes('enter an amount in dollars')
);
await c.fill('[data-bu="projects.2.amount"]', '3999');
check('typing keeps the cursor', await c.evaluate(() => document.activeElement.dataset.bu === 'projects.2.amount'));
await c.check('[data-bu="projects.2.giveaway"]');
await c.screenshot({ path: '/tmp/shots/bundles-admin-edit.png', fullPage: true });
await c.click('[data-act=buedit][data-id=""]');
await c.click('[data-act=bumove][data-id=wh][data-d="-1"]');
await c.click('[data-act=buaddproject]');
await c.fill('[data-bu="projects.6.name"]', '<b>Zoning</b>');
await c.fill('[data-bu="projects.6.amount"]', '2500');
await c.click('[data-act=buaddbonus]');
await c.fill('[data-bu="bonuses.5.name"]', 'Drain cleaning');
await c.fill('[data-bu="bonuses.5.value"]', '250');
await c.selectOption('[data-bu="bonuses.5.tier"]', '1');
check('a second bonus in tier 1 clears the warning', !(await body(c)).includes('tier 1 gives them nothing'));
await c.click('[data-act=buedit][data-id=b_duct]');
await c.click('[data-act=buremove][data-id=b_duct]');
await c.click('[data-act=butier][data-d="1"]');
await c.click('[data-act=buaddrebate]');
await c.fill('[data-bu="rebates.2.name"]', 'Federal rebate');
await c.selectOption('[data-bu="rebates.2.how"]', 'before');
await c.fill('[data-bu="days"]', '45');
await c.click('[data-act=busave]');
await c.waitForTimeout(200);
const saved = await c.evaluate(() => Bundles.get());
check(
  'saved: price, order, added and removed rows, tiers, days, rebates',
  saved.projects[1].id === 'wh' &&
    saved.projects[1].amount === 3999 &&
    saved.projects[1].giveaway === true &&
    saved.projects[6].name === '<b>Zoning</b>' &&
    !saved.bonuses.some(x => x.id === 'b_duct') &&
    saved.tiers === 4 &&
    saved.days === 45 &&
    saved.rebates[2].how === 'before',
  saved
);
check('names are shown as text, never as HTML', (await body(c)).includes('<b>Zoning</b>'));
// what the console sends over the pod code is what the phone's handler stores; here it is handed over directly
await f.evaluate(d => Bundles.useLocal(d), saved);
await home(f, OLD);
await goto(f, 'bundle');
check(
  'the phone shows the new project and price',
  (await text(f)).includes('<b>Zoning</b>') && (await text(f)).includes('$3,999')
);
await f.reload();
await f.waitForTimeout(900);
check('the phone keeps the setup', (await f.evaluate(() => Bundles.get().days)) === 45);
await c.reload();
await c.waitForTimeout(900);
await openTab(c);
check('the saved setup is still in Admin', (await c.inputValue('[data-bu="days"]')) === '45');
await c.click('[data-act=bureset]');
await c.waitForTimeout(200);
check('restored', (await c.inputValue('[data-bu="days"]')) === '30');
await c.click('[data-act=admscope][data-v=platform]');
await c.waitForTimeout(200);
check('platform scope keeps the tab', (await c.textContent('#app')).includes('Save for every company'));
await c.close();

// prices saved on the computer before 0.48.0
const OLDP = {
  custom: true,
  at: 5,
  sys: { 3: 9900 },
  stage: { single: 1, twoStage: 1.3, variable: 1.5 },
  insRate: 2.5,
  wh: 2999,
  wt: 4100,
  bonuses: [
    { at: 1, name: 'Air purification upgrade', value: 700 },
    { at: 2, name: 'Duct cleaning', value: 850 },
  ],
  months: 48,
  apr: 5.9,
  finLabel: '5.9% for 48 months',
  design: { outdoor: 99 },
};
const oldInit = `localStorage.setItem('whcoach_hh_pricing', '${JSON.stringify(OLDP)}');`;
const carried = d =>
  d.sys[3] === 9900 &&
  d.projects.find(p => p.id === 'ins').amount === 2.5 &&
  d.projects.find(p => p.id === 'wh').amount === 2999 &&
  d.projects.find(p => p.id === 'duct').amount === 850 &&
  d.tiers === 2 &&
  d.bonuses.length === 2 &&
  d.bonuses[1].value === 850 &&
  d.finance.months === 48 &&
  d.finance.apr === 5.9 &&
  d.design.outdoor === 99 &&
  d.design.indoor === 75;

// ---------- signed in ----------
const own = { ...saved, days: 21 };
const ctx = await browser.newContext({ viewport: { width: 1024, height: 1100 }, serviceWorkers: 'block' });
const s = await open(FIELD, {
  ctx,
  fake: './fake-supabase.js',
  init: `window.__rpc = { bundle_setup: async () => ({ data: { company: ${JSON.stringify(own)}, platform: null }, error: null }) };`,
});
check(
  'signed in: the company setup loads',
  await s.evaluate(() => Bundles.get().days === 21 && Bundles.source() === 'company' && Bundles.priced())
);
await s.close();
const off = await open(FIELD, {
  ctx,
  fake: './fake-supabase.js',
  init: `window.__rpc = { bundle_setup: async () => ({ data: null, error: { message: 'no signal' } }) };`,
});
check('no signal: the last setup still applies', (await off.evaluate(() => Bundles.get().days)) === 21);
await ctx.close();
const none = await open(FIELD, {
  fake: './fake-supabase.js',
  init: `window.__rpc = { bundle_setup: async () => ({ data: { company: null, platform: ${JSON.stringify(saved)} }, error: null }) };`,
});
const blank = await none.evaluate(() => {
  const x = Bundles.get();
  return {
    priced: Bundles.priced(),
    money:
      x.projects.some(p => p.amount) ||
      x.bonuses.some(p => p.value) ||
      Object.values(x.sys).some(v => v) ||
      x.rebates.length > 0,
    names: x.projects.length,
  };
});
check(
  "no company setup: the platform's projects, never its prices",
  !blank.priced && !blank.money && blank.names === 7,
  blank
);
const demoSave = await none.evaluate(d => (Bundles.useLocal(d), Bundles.priced()), saved);
check('a setup saved in the demo never counts once signed in', demoSave === false);
const kept = await open(FIELD, {
  fake: './fake-supabase.js',
  init:
    oldInit +
    `window.__rpc = { bundle_setup: async () => ({ data: { company: null, platform: null }, error: null }) };`,
});
check(
  'old prices stay in use until the company saves its setup',
  carried(await kept.evaluate(() => Bundles.get())),
  await kept.evaluate(() => Bundles.get())
);

const conInit = (role, company = own) => `localStorage.setItem('fake_role', '${role}'); window.__saved = [];
  window.__rpc = { bundle_setup: async () => ({ data: { company: ${JSON.stringify(company)}, platform: null }, error: null }),
    set_bundle_setup: async a => (window.__saved.push(a.p_setup), { data: a.p_setup, error: null }) };`;
const m = await open(CONSOLE, { fake: './fake-supabase-console.js', init: conInit('manager') });
await openTab(m);
await m.fill('[data-bu="days"]', '14');
await m.click('[data-act=busave]');
await m.waitForTimeout(300);
const sent = await m.evaluate(() => window.__saved);
check(
  'manager: saves through set_bundle_setup',
  sent.length === 1 && sent[0].days === 14 && Object.keys(sent[0]).length === 9,
  sent
);
const first = await open(CONSOLE, { fake: './fake-supabase-console.js', init: oldInit + conInit('admin', null) });
await openTab(first);
check(
  'old prices are filled in, ready to save for the company',
  (await body(first)).includes('prices saved from before') && (await first.isEnabled('[data-act=busave]'))
);
await first.screenshot({ path: '/tmp/shots/bundles-admin-old.png', fullPage: true });
await first.click('[data-act=busave]');
await first.waitForTimeout(300);
check(
  'and carry over',
  carried((await first.evaluate(() => window.__saved))[0]),
  await first.evaluate(() => window.__saved)
);
check(
  'then the old copy is gone',
  (await first.evaluate(() => localStorage.getItem('whcoach_hh_pricing'))) === null ||
    (await first.evaluate(() => Bundles.old())) === null
);
const l = await open(CONSOLE, { fake: './fake-supabase-console.js', init: conInit('lead') });
await openTab(l);
check(
  'pod leader: reads only',
  (await l.locator('[data-bu]:enabled').count()) === 0 && (await l.locator('#admBody [data-act^=bu]').count()) === 0
);
const x = await open(CONSOLE, {
  fake: './fake-supabase-console.js',
  init: `localStorage.setItem('fake_role', 'manager'); window.__rpc = { bundle_setup: async () => ({ data: null, error: { message: 'down' } }) };`,
});
await openTab(x);
check(
  'a setup that cannot load is never shown or saved over',
  (await x.locator('[data-act=busave]').count()) === 0 &&
    (await x.textContent('#badmMsg')).includes('could not be loaded')
);

check('no page errors', !errors.length, errors);
console.log(`${passed} checks passed`);
console.log(fails.length ? 'FAILS:\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
