// 0.47.0: turnover rules (age rules, ratings, the repair limit).
//  - field app, demo: each system just below and at its age; a 10-year-old system with no faults is "Plan for it" and
//    suggested in the bundle, a 9-year-old is not; age never changes the number score; coaching lines; softener age
//  - console, demo: Admin > Turnover rules changes both the rating and the bundle, checks what is typed, restores
//  - signed in: the company's rules load and are kept for offline; managers save, pod leaders only read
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
/** Sets one section's answers (nothing else inspected) and returns its rating and what the bundle suggests. */
const rate = (page, m, bag) =>
  page.evaluate(
    ({ m, bag }) => {
      ['hvac', 'wh', 'water', 'elec', 'air', 'ins'].forEach(x => {
        const b = HH.bag(x);
        Object.keys(b).forEach(k => delete b[k]);
      });
      Object.assign(HH.bag(m), bag);
      const cat = HH.summary().cats[0];
      return {
        rating: RATINGS[cat.l].name,
        score: cat.s,
        why: cat.top,
        rec: HH.bundle()
          .items.filter(i => i.rec)
          .map(i => i.k),
      };
    },
    { m, bag }
  );
const HVAC = { sysType: 'ac', refrig: 'r410', tons: '3' };
const PANEL = { brand: 'siemens', amps: '200', surge: 'yes' };
const SOFT = { hard: '1', soft: 'working' };

// ---------- field app, demo ----------
const f = await open(FIELD, { init: () => localStorage.setItem('whcoach_role', '"sales"') });
check(
  'the four ratings, best to worst',
  (await f.evaluate(() => RATINGS.map(r => r.name).join('|'))) ===
    'Healthy|Keep an eye on it|Plan for it|Take care of it now'
);
await startVisit(f);
for (const [name, m, bag, below, at, rating, suggested] of [
  ['heating and cooling', 'hvac', { ...HVAC, age: 'AGE' }, 9, 10, 'Plan for it', true],
  ['tank water heater', 'wh', { type: 'gasTank', age: 'AGE' }, 6, 7, 'Plan for it', true],
  ['water heater, type not picked', 'wh', { age: 'AGE' }, 6, 7, 'Plan for it', true],
  ['tankless water heater', 'wh', { type: 'tankless', age: 'AGE' }, 11, 12, 'Keep an eye on it', false],
  ['softener', 'water', { ...SOFT, softAge: 'AGE' }, 7, 8, 'Plan for it', true],
  ['panel', 'elec', { ...PANEL, age: 'AGE' }, 12, 13, 'Keep an eye on it', false],
]) {
  const withAge = a => Object.fromEntries(Object.entries(bag).map(([k, v]) => [k, v === 'AGE' ? String(a) : v]));
  const young = await rate(f, m, withAge(below)),
    old = await rate(f, m, withAge(at));
  check(`${name}, ${below} years: healthy and not suggested`, young.rating === 'Healthy' && !young.rec.length, young);
  check(`${name}, ${at} years: ${rating}`, old.rating === rating && old.why.includes(`${at} years old`), old);
  check(`${name}, ${at} years: ${suggested ? 'suggested' : 'not suggested'}`, !!old.rec.length === suggested, old);
}
const ten = await rate(f, 'hvac', { ...HVAC, age: '10' });
check('the number score is the checks alone (10 years: 75)', ten.score === 75, ten);
const sixteen = await rate(f, 'hvac', { ...HVAC, age: '16' });
check('age alone can reach the worst rating through the score', sixteen.rating === 'Take care of it now', sixteen);
const worse = await rate(f, 'elec', { ...PANEL, brand: 'fpe', age: '13' });
check('a worse score wins over the age rule', worse.rating === 'Take care of it now', worse);
const none = await rate(f, 'water', { hard: '1', soft: 'none', softAge: '20' });
check('no softener: its age does not count', none.rating === 'Healthy' || !/Softener is/.test(none.why), none);

// the check screen: rating card, reason, wording by age
const card = async (m, bag) => {
  await rate(f, m, bag);
  await goto(f, m);
  return (await f.textContent('.ph-body')).replace(/\s+/g, ' ');
};
let t = await card('hvac', { ...HVAC, age: '10' });
check(
  '10-year-old system: says plan, at risk of failure, no fault found',
  t.includes('Plan for it') &&
    t.includes('10 years old: plan to replace it before it fails') &&
    t.includes('puts it at risk of failure. No fault was found today.'),
  t.slice(0, 500)
);
check(
  '10-year-old system: coaching line starts the conversation, not "end of its life"',
  t.includes('Your system is working today. At 10 years old') &&
    t.includes('start thinking about replacement') &&
    !/end of (its )?typical life/.test(t),
  t.slice(0, 700)
);
await f.screenshot({ path: '/tmp/shots/turnover-hvac10.png', fullPage: true });
t = await card('hvac', { ...HVAC, age: '10', refrig: 'r22' });
check(
  'with a finding, it never says no fault was found',
  !t.includes('No fault was found') && !t.includes('working today'),
  t.slice(0, 500)
);
t = await card('hvac', { ...HVAC, age: '9' });
check('9-year-old system: no replacement talk', !/replac/i.test(t.split('Coach')[0]) && t.includes('Healthy'), t);
t = await card('wh', { type: 'gasTank', age: '7' });
check('tank coaching line from 7 years', t.includes('Plan the water heater before it fails'), t.slice(0, 500));
t = await card('wh', { type: 'tankless', age: '11' });
check('no tankless coaching line at 11', !t.includes('last flushed'), t.slice(0, 500));
t = await card('wh', { type: 'tankless', age: '12' });
check('tankless coaching line from 12 years', t.includes('last flushed'), t.slice(0, 500));
// the softener's age is asked only when there is a softener, and speech fills it only when it names the softener
t = await card('water', { soft: 'none' });
check('softener age hidden without a softener', !t.includes('Softener age'), t.slice(0, 500));
t = await card('water', { soft: 'bypassed' });
check('softener age asked with a softener', t.includes('Softener age'), t.slice(0, 500));
const heard = await f.evaluate(() => {
  AutoFill.setMode('auto');
  AutoFill.line('We have lived in this house for 9 years now.');
  const other = HH.bag('water').softAge;
  AutoFill.line('The softener is 9 years old.');
  return { other: other || '', named: String(HH.bag('water').softAge || '') };
});
check('speech fills the softener age only when it names the softener', !heard.other && heard.named === '9', heard);

// the bundle and Home Score screens
await rate(f, 'hvac', { ...HVAC, age: '10' });
await f.evaluate(() => Object.assign(HH.bag('wh'), { type: 'tankless', age: '5' }));
await goto(f, 'bundle');
const sysBtn = f.locator('[data-hh=bitem]').first();
check('bundle: the 10-year-old system starts included', (await sysBtn.getAttribute('aria-pressed')) === 'true');
check('bundle: a tap target of at least 52 px', (await sysBtn.boundingBox()).height >= 52, await sysBtn.boundingBox());
await f.screenshot({ path: '/tmp/shots/turnover-bundle.png', fullPage: true });
await sysBtn.click();
check(
  'bundle: tapping takes it out',
  (await f.locator('[data-hh=bitem]').first().getAttribute('aria-pressed')) === 'false'
);
await goto(f, 'score');
const rows = await f.locator('.hh-srow').allTextContents();
check(
  'Home Score: worst rating first',
  rows[0].includes('Plan for it') && rows[1].includes('Healthy') && /Not inspected/.test(rows.at(-1)),
  rows
);
await f.screenshot({ path: '/tmp/shots/turnover-score.png', fullPage: true });

// ---------- console, demo ----------
const c = await open(CONSOLE, { size: { width: 1366, height: 950 } });
const openTab = async p => {
  await p.click('#tab-admin');
  await p.waitForTimeout(400);
  await p.click('[data-act=admtab][data-v=turnover]');
  await p.waitForTimeout(400);
};
await openTab(c);
const ages = await c.locator('[data-to=age]').evaluateAll(l => l.map(x => x.dataset.k + ':' + x.value).join(' '));
check('Admin shows the standard rules', ages === 'wh_tank:7 softener:8 hvac:10 wh_tankless:12 panel:13', ages);
check(
  'Save is off, and nothing says unsaved, until something changes',
  (await c.isDisabled('[data-act=tosave]')) && !(await c.isVisible('#tadmDirty'))
);
await c.screenshot({ path: '/tmp/shots/turnover-admin.png', fullPage: true });
await c.fill('[data-to=age][data-k=hvac]', '9.5');
check('unsaved changes shown', await c.isVisible('#tadmDirty'));
await c.click('[data-act=tosave]');
check('a part year is turned away in plain words', (await c.textContent('#tadmMsg')).includes('whole number'));
await c.fill('[data-to=age][data-k=hvac]', '');
await c.click('[data-act=tosave]');
check('an empty age is turned away', (await c.textContent('#tadmMsg')).includes('Heating and cooling: enter an age'));
await c.fill('[data-to=age][data-k=hvac]', '9');
await c.selectOption('[data-to=rating][data-k=panel]', 'plan');
await c.fill('[data-to=limit]', '2500');
await c.click('[data-act=toper][data-v=trade]');
check('switching what counts keeps what was typed', (await c.inputValue('[data-to=limit]')) === '2500');
await c.click('[data-act=tosave]');
await c.waitForTimeout(200);
const saved = await c.evaluate(() => TurnoverRules.get());
check(
  'saved: the console uses the new rules at once',
  saved.systems.hvac.age === 9 &&
    saved.systems.panel.rating === 'plan' &&
    saved.repair_limit === 2500 &&
    saved.limit_per === 'trade',
  saved
);
// what the console sends over the pod code is what the phone's handler stores; here it is handed over directly
await f.evaluate(d => TurnoverRules.use(d, 'local'), saved);
const nine = await rate(f, 'hvac', { ...HVAC, age: '9' });
check(
  'after the change in Admin, a 9-year-old system is rated and suggested',
  nine.rating === 'Plan for it' && nine.rec.length === 1,
  nine
);
await f.reload();
await f.waitForTimeout(1000);
check('the phone keeps the rules', (await f.evaluate(() => TurnoverRules.get().systems.hvac.age)) === 9);
await c.reload();
await c.waitForTimeout(1000);
await openTab(c);
check('the saved rules are still in Admin', (await c.inputValue('[data-to=age][data-k=hvac]')) === '9');
await c.click('[data-act=toreset]');
await c.waitForTimeout(200);
check('restored', (await c.inputValue('[data-to=age][data-k=hvac]')) === '10');
await c.click('[data-act=admscope][data-v=platform]');
await c.waitForTimeout(200);
check('platform scope keeps the tab', (await c.textContent('#app')).includes('Save for every company'));
await c.click('[data-act=admscope][data-v=company]');
// the live monitor: the rating from the phone, or from the score when an older phone sends none
const mon = await c.evaluate(() =>
  HH.summaryHTML({
    score: 80,
    systems: 1,
    cats: [
      { n: 'Older phone', s: 60, top: '' },
      { n: 'Newer <b>phone</b>', s: 75, l: 2, top: '' },
      { n: 'Bad level', s: 90, l: 9, top: '' },
    ],
  })
);
check(
  'monitor: ratings, with a fallback for older phones, escaped',
  (mon.match(/Plan for it/g) || []).length === 2 && mon.includes('Healthy') && !mon.includes('<b>phone</b>'),
  mon
);

// ---------- signed in ----------
const RULES14 = structuredClone(await c.evaluate(() => TURNOVER_DEFAULTS));
RULES14.systems.hvac.age = 14;
const ctx = await browser.newContext({ viewport: { width: 1024, height: 1100 } });
const s = await open(FIELD, {
  ctx,
  fake: './fake-supabase.js',
  init: `localStorage.setItem('whcoach_role', '"sales"');
    window.__rpc = { turnover_rules: async () => window.__down ? { data: null, error: { message: 'down' } } : { data: { company: ${JSON.stringify(RULES14)}, platform: null }, error: null } };`,
});
const got = await s.evaluate(() => ({ age: TurnoverRules.get().systems.hvac.age, src: TurnoverRules.source() }));
check('signed in: the company rules load', got.age === 14 && got.src === 'company', got);
await s.close();
const off = await open(FIELD, {
  ctx,
  fake: './fake-supabase.js',
  init: `window.__rpc = { turnover_rules: async () => ({ data: null, error: { message: 'no signal' } }) };`,
});
check('no signal: the last rules still apply', (await off.evaluate(() => TurnoverRules.get().systems.hvac.age)) === 14);
await ctx.close();

const conInit = role => `localStorage.setItem('fake_role', '${role}'); window.__saved = [];
  window.__rpc = { turnover_rules: async () => ({ data: { company: ${JSON.stringify(RULES14)}, platform: null }, error: null }),
    set_turnover_rules: async a => (window.__saved.push(a.p_rules), { data: a.p_rules, error: null }) };`;
const m = await open(CONSOLE, { fake: './fake-supabase-console.js', init: conInit('manager') });
await openTab(m);
check('manager: sees the company rules', (await m.inputValue('[data-to=age][data-k=hvac]')) === '14');
await m.fill('[data-to=age][data-k=hvac]', '11');
await m.click('[data-act=tosave]');
await m.waitForTimeout(300);
const sent = await m.evaluate(() => window.__saved);
check(
  'manager: saves through set_turnover_rules',
  sent.length === 1 &&
    sent[0].systems.hvac.age === 11 &&
    Object.keys(sent[0]).sort().join() === 'limit_per,repair_limit,systems',
  sent
);
const l = await open(CONSOLE, { fake: './fake-supabase-console.js', init: conInit('lead') });
await openTab(l);
check(
  'pod leader: reads only',
  (await l.locator('[data-act=tosave],[data-act=toreset]').count()) === 0 &&
    (await l.locator('[data-to]:enabled,[data-act=toper]:enabled').count()) === 0
);
const x = await open(CONSOLE, {
  fake: './fake-supabase-console.js',
  init: `localStorage.setItem('fake_role', 'manager'); window.__rpc = { turnover_rules: async () => ({ data: null, error: { message: 'down' } }) };`,
});
await openTab(x);
check(
  'rules that cannot load are never shown or saved over',
  (await x.locator('[data-act=tosave]').count()) === 0 &&
    (await x.textContent('#tadmMsg')).includes('could not be loaded')
);

check('no page errors', !errors.length, errors);
console.log(`${passed} checks passed`);
console.log(fails.length ? 'FAILS:\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
