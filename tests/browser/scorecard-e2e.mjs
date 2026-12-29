// 0.52.0: the homeowner's scorecard and home plan (The Whole-Home Visit, upgrade 6).
//  - healthy first, a plain sentence for each area, and no price anywhere, whoever runs the visit
//  - the home plan: where each item starts, and it stays where the homeowner puts it
//  - the PDF: made on the device without internet, the same after a yes or a no, with its photos
//  - the next visit: nothing opens until the person confirms the home; what isn't checked keeps its rating and date
//  - signed in: saved with its photos in the company's folder, and no sample data; older templates as they were
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const FIELD = 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const SHOT = process.env.SHOTS; // a folder: keeps a picture of each screen
const out = mkdtempSync(join(tmpdir(), 'scorecard-'));
const fails = [],
  errors = [];
let passed = 0;
const check = (name, ok, detail) => {
  if (ok) passed++;
  else fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const PRICE = /\$\s?\d/;
const words = async (page, sel = '#phone') =>
  (await page.locator(sel).count())
    ? ((await page.locator(sel).first().innerText()) || '').replace(/\s+/g, ' ').trim()
    : '';
const tap = async (page, sel) => {
  await page.locator(sel).first().click();
  await page.waitForTimeout(80);
};
const go = async (page, key) => {
  await page.evaluate(k => {
    F.v = null;
    F.idx = visibleSteps().findIndex(s => s.key === k);
    renderField();
  }, key);
  await page.waitForTimeout(80);
};
const shot = async (page, name) => {
  if (!SHOT) return;
  await page.evaluate(() => document.getElementById('toast') && (document.getElementById('toast').hidden = true));
  await page.screenshot({ path: join(SHOT, name + '.png') });
};
/** Five areas looked at: two healthy, one worn, one only old, one to take care of now. */
const HOME = {
  elec: { brand: 'siemens', age: 6, amps: '200', surge: 'yes' },
  plumb: { pipe: 'copper', shutoff: 'found' },
  hvac: { age: 12 },
  wh: { type: 'gasTank', age: 9, whFlags: ['rustTank'] },
  air: { fType: 'none', fCond: 'clogged', airFlags: ['musty'] },
};
/** Puts what was seen into the visit, and a photo of two areas. */
const look = (page, home = HOME, photos = ['wh', 'elec']) =>
  page.evaluate(
    ([h, ph]) => {
      for (const [m, d] of Object.entries(h)) Object.assign(HH.bag(m), d);
      ph.forEach((m, i) => {
        const c = document.createElement('canvas');
        c.width = 400;
        c.height = 300;
        const x = c.getContext('2d');
        x.fillStyle = ['#7f8c99', '#a58f6f'][i % 2];
        x.fillRect(0, 0, 400, 300);
        x.fillStyle = '#eee';
        x.fillRect(150, 40, 100, 220);
        F.data['v_ph_' + m] = [{ name: 'image.jpg', src: c.toDataURL('image/jpeg', 0.8) }];
      });
    },
    [home, photos]
  );
async function open({ size = { width: 820, height: 1400 }, init = '', fake = false, ctx = null, setup = null } = {}) {
  const c =
    ctx || (await browser.newContext({ viewport: size, deviceScaleFactor: SHOT ? 2 : 1, acceptDownloads: true }));
  const page = await c.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  if (init) await page.addInitScript(init);
  if (setup) await page.addInitScript(setup);
  await page.route(/emqx|hivemq|huggingface|jsdelivr/, r => r.abort());
  if (fake) {
    await page.addInitScript(() => localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' })));
    const body = readFileSync(new URL('fake-supabase.js', import.meta.url), 'utf8');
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
  await page.goto(FIELD);
  await page.waitForTimeout(1000);
  return page;
}
const start = async page => {
  await page.click('[data-act=openjob] >> nth=0');
  await page.click('[data-act=start]');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    F.timers.forEach(clearTimeout);
    F.tx = [];
  });
};
/** A demo visit on this template. */
async function visit(track, { size, trades, lead = 'duct', health = 'yes', process = '' } = {}) {
  const page = await open({
    size,
    init: `localStorage.setItem('whcoach_role', '"${track}"'); localStorage.setItem('whcoach_demo_trades', '${JSON.stringify(trades || (track === 'tech' ? { role: 'tech', trade: 'hvac' } : { role: 'sales', sell_trades: [] }))}');`,
  });
  await page.evaluate(([t, x]) => Services.process.importPublished(x ? window[x]() : visitSeed(t)), [track, process]);
  await page.reload();
  await page.waitForTimeout(900);
  await start(page);
  await page.evaluate(
    ([l, h]) => {
      F.vSuggested = true;
      F.data.v_lead = l;
      F.data.v_health = VISIT_HEALTH[h];
      F.data.e_top_pain = 'there’s dust everywhere';
    },
    [lead, health]
  );
  return page;
}
const names = page => page.locator('#scRows .sc-row .sc-what b').allInnerTexts();
const col = (page, c) => page.locator(`[data-col=${c}] .hp-item b`).allInnerTexts();

// ---------- step 7: the scorecard ----------
const s = await visit('sales');
await go(s, 'findings');
check('nothing checked yet: it says so', (await words(s)).includes('Look at the areas of the home in step 6 first'));
await go(s, 'assessment');
await look(s);
await go(s, 'findings');
check(
  'healthy first',
  (await names(s)).join() === 'Electrical,Plumbing,Heating and cooling,Water heater,Air and ducts',
  await names(s)
);
const seven = await words(s, '#scRows');
check(
  'a plain sentence for each area',
  seven.includes('This looks good. Nothing to do here.') &&
    seven.includes('There’s rust on the tank or its fittings.') &&
    seven.includes('Working today. At its age, it’s at risk of failure.'),
  seven
);
check('ages', seven.includes('12 years old') && seven.includes('9 years old') && seven.includes('6 years old'), seven);
check('no number score', !(await s.locator('.hh-ring').count()));
check(
  'an area without a photo still shows, with a reminder',
  seven.includes('No photo yet') && (await s.locator('#scRows img').count()) === 2,
  await s.locator('#scRows img').count()
);
await s.fill('#scDid', 'We set your duct cleaning for Tuesday');
await s.locator('#scWhy').evaluate(e => e.scrollIntoView());
await shot(s, 'scorecard');
await s.fill('#scDid', 'Duct cleaning for $499');
await s.locator('#scDid').blur();
await s.waitForTimeout(100);
check(
  'a price is not taken',
  !(await s.evaluate(() => JSON.stringify(HOMECARD.doc('')))).includes('499') &&
    !(await s.inputValue('#scDid')).includes('$'),
  await s.inputValue('#scDid')
);
await tap(s, '[data-act=scedit][data-k=wh]');
check(
  'change one area',
  (await words(s, '.ph-head h2')) === 'What they’ll see' && (await s.locator('.sc-pics .on').count()) === 1
);
await shot(s, 'change');
await s.fill('#scSay', 'Rust on the fitting at the top.');
await tap(s, '[data-act=scclose]');
check('the sentence is theirs to change', (await words(s, '#scRows')).includes('Rust on the fitting at the top.'));
await s.evaluate(() => (HH.bag('wh').whFlags = ['leak']));
await go(s, 'findings');
check(
  'a new finding replaces the old sentence',
  (await words(s, '#scRows')).includes('The tank is leaking.'),
  await words(s, '#scRows')
);
await s.evaluate(() => (HH.bag('wh').whFlags = ['rustTank']));
await go(s, 'findings');
await tap(s, '[data-act=scshow]');
const shown = await words(s);
check(
  'what the homeowner sees',
  shown.includes('Your whole-home health scorecard') &&
    shown.includes('Why you called') &&
    shown.includes('“There’s dust everywhere.”') &&
    shown.includes('We set your duct cleaning for Tuesday.'),
  shown
);
check(
  'without notes for the rep or a way to change it',
  !/No photo yet|Change|Coach|Step 7/.test(shown) && (await s.locator('#phone button').count()) === 1,
  shown
);
await shot(s, 'show-them');
await tap(s, '[data-act=scclose]');
const low52 = () =>
  s.evaluate(() =>
    [...document.querySelectorAll('.sc-form button, .sc-row button, #homePlan button, #scGive button, .sc-form .input')]
      .filter(b => b.offsetHeight < 52)
      .map(b => b.textContent + b.offsetHeight)
  );
check('large buttons in step 7', !(await low52()).length, await low52());

// ---------- step 8: the home plan ----------
await go(s, 'options');
check(
  'the plan comes before the options',
  (await words(s, '.ph-head h2')) === 'Build the home plan together' &&
    (await words(s)).indexOf('One to five years') < (await words(s)).lastIndexOf('Which of these three')
);
check(
  'why they called is in Now',
  (await col(s, 'now')).length === 1 && (await words(s, '[data-col=now]')).includes('Why you called.'),
  await col(s, 'now')
);
check('worn: the next 12 months', (await words(s, '[data-col=year]')).includes('Water heater'), await col(s, 'year'));
check(
  'only old: one to five years',
  (await words(s, '[data-col=later]')).includes('Heating and cooling'),
  await col(s, 'later')
);
check(
  'healthy areas are not on it',
  (await words(s, '#homePlan')).includes('Healthy areas aren’t on the plan: electrical and plumbing.')
);
await s.locator('#homePlan').evaluate(e => e.scrollIntoView());
await shot(s, 'home-plan');
const opts = await words(s, '.v-opts');
await tap(s, '[data-act=scmove][data-k="hvac:0"]');
check(
  'why it was put there',
  (await words(s)).includes(
    'The app suggested one to five years, because it’s working, and its age is the only reason.'
  ),
  await words(s)
);
await shot(s, 'move');
await tap(s, '[data-act=scto][data-to=year]');
check('the order is shown', (await words(s, '#scPlace')) === 'Order on the plan: 3 of 3', await words(s, '#scPlace'));
await tap(s, '[data-act=scto][data-to=up]');
await tap(s, '.ph-foot [data-act=scclose]');
check(
  'their order',
  (await words(s, '[data-col=year]')).indexOf('Heating') < (await words(s, '[data-col=year]')).indexOf('Water heater'),
  await words(s, '[data-col=year]')
);
await tap(s, '[data-act=scmove][data-k=wh]');
await tap(s, '[data-act=scto][data-to=top]');
await tap(s, '.ph-foot [data-act=scclose]');
check(
  'matters most: the first in Now',
  (await words(s, '[data-col=now]')).includes('1 Water heater'),
  await words(s, '[data-col=now]')
);
await tap(s, '[data-act=scmove][data-k=wh]');
await tap(s, '[data-act=scto][data-to=down]');
await tap(s, '[data-act=scto][data-to=down]');
await tap(s, '.ph-foot [data-act=scclose]');
check(
  'down past the end of a column goes to the next one',
  (await words(s, '[data-col=year]')).includes('2 Water heater'),
  await words(s, '#homePlan')
);
await s.evaluate(() => (HH.bag('hvac').age = 16));
await go(s, 'findings');
check('the rating changed', (await words(s, '#scRows')).includes('at high risk of failure'));
await go(s, 'options');
check(
  'and it still stays where they put it',
  (await words(s, '[data-col=year]')).includes('Heating and cooling'),
  await words(s, '#homePlan')
);
await s.evaluate(() => (F.data.v_sc.col = {}));
await go(s, 'options');
check('age alone can be Now', (await words(s, '[data-col=now]')).includes('Heating and cooling'));
await s.evaluate(() => (HH.bag('hvac').age = 12));
await go(s, 'options');
check('moving an item doesn’t change the options', (await words(s, '.v-opts')) === opts, opts);
check('large buttons in step 8', !(await low52()).length, await low52());
const healthy = await s.evaluate(() => {
  const was = JSON.stringify(HH.state().d);
  HH.state().d = { air: {} };
  Object.assign(HH.bag('air'), { fType: 'm8', fCond: 'clean' });
  const p = HOMECARD.plan();
  HH.state().d = JSON.parse(was);
  return p;
});
check(
  'what they called about is on the plan when all is healthy',
  healthy.length === 1 && healthy[0].name === 'Duct cleaning' && healthy[0].col === 'now',
  healthy
);

// ---------- step 12: the PDF ----------
await s.evaluate(() => {
  F.data.f_fu = 'In six months, for the spring tune-up';
  F.data.f_outcome = 'Not sold';
});
await go(s, 'afteryes');
check('the next visit is asked for once', (await s.locator('#phone [data-fv=f_fu]').count()) === 1);
await s.locator('#scGive').evaluate(e => e.scrollIntoView());
await shot(s, 'give');
await s.context().setOffline(true);
await s.evaluate(() => (F.data.f_fu = 'In six months, for the spring tune-up ($89)'));
const [file] = await Promise.all([s.waitForEvent('download'), s.click('[data-act=scpdf]')]);
await file.saveAs(join(out, 'no.pdf'));
await s.context().setOffline(false);
const pdf = readFileSync(join(out, 'no.pdf'), 'latin1');
check(
  'a PDF, made without internet',
  pdf.startsWith('%PDF-1.4') && pdf.trimEnd().endsWith('%%EOF') && (pdf.match(/\/Type \/Page /g) || []).length === 2,
  pdf.length
);
check('with both photos, and a drawing where there is none', (pdf.match(/\/DCTDecode/g) || []).length === 5);
// what is written on it, line by line
const said = raw =>
  [...raw.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
    .map(m =>
      m[1]
        .replace(/\\(\d{3})/g, (_, o) => ({ 0o222: '’', 0o223: '“', 0o224: '”', 0o267: '·' })[parseInt(o, 8)] || '?')
        .replace(/\\(.)/g, '$1')
    )
    .join(' ');
const text = said(pdf);
check(
  'the words on it',
  [
    'Your whole-home health scorecard',
    'Duct cleaning. “There’s dust everywhere.”',
    'Rust on the fitting at the top.',
    'Take care of it now',
    'Your home plan',
    'Next 12 months',
    'How old things are',
    '12 years',
    'In six months',
    '(555) 010-0100',
    'Page 2 of 2',
  ].every(x => text.includes(x)),
  text
);
check('no price on it', !PRICE.test(text) && !text.includes('89'), text);
const table = pdf.slice(pdf.lastIndexOf('\nxref\n'));
const spots = [...table.matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]);
check(
  'its table of contents is right',
  spots.length > 8 && spots.every((p, i) => pdf.startsWith(`${i + 1} 0 obj`, p)),
  spots
);
check('it says they have it', (await words(s, '#scGive')).includes('They have their scorecard.'));
const sold = await s.evaluate(() => {
  F.data.f_outcome = 'Sold today';
  return HOMECARD.pdf().raw();
});
check('the same after a yes', said(sold) === text);
const long = await s.evaluate(() => {
  const st = HH.state();
  while (st.units.length < 6)
    st.units.push({ id: 'x' + st.units.length, name: 'System with a long name ' + (st.units.length + 1) });
  st.units.forEach((_, u) =>
    ['hvac', 'air'].forEach(m => Object.assign(HH.bag(m, u), { age: 12, vis: ['oil'], fCond: 'dirty' }))
  );
  F.data.v_sc.words = 'Nguyễn 漢 (it’s \\ hot)';
  const d = HOMECARD.pdf(),
    raw = d.raw();
  st.units.length = 1;
  return { n: d.pages(), raw, ys: [...raw.matchAll(/Tf [\d. ]+ rg [\d.]+ (-?[\d.]+) Td/g)].map(m => +m[1]) };
});
check(
  'a big home gets more pages, and nothing runs off one',
  long.n > 2 && long.ys.every(y => y > 30 && y < 760) && said(long.raw).includes(`Page ${long.n} of ${long.n}`),
  [long.n, Math.min(...long.ys)]
);
check('letters the font doesn’t have', said(long.raw).includes('Nguyen (it’s \\ hot)'), said(long.raw).slice(0, 400));
await s.evaluate(() => (F.data.v_sc.words = null));
// the share menu, where there is one
const shared = await s.evaluate(async () => {
  let got = null;
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  Object.defineProperty(navigator, 'share', { value: async x => void (got = x.files[0]), configurable: true });
  document.querySelector('[data-act=scpdf]').click();
  await new Promise(r => setTimeout(r, 200));
  return got && [got.name, got.type, got.size > 1000];
});
check(
  'the share menu gets the file',
  shared && shared.join() === 'Whole-home-scorecard.pdf,application/pdf,true',
  shared
);
const facts = await s.evaluate(() => VISITUI.facts());
check(
  'the job notes have the plan',
  facts.some(([k, v]) => k === 'Home plan' && /^Now: air and ducts; Next 12 months: water heater/.test(v)) &&
    facts.some(([k]) => k === 'Scorecard'),
  facts
);

// ---------- the next visit, demo ----------
await s.evaluate(() => persistVisit());
await s.evaluate(() => {
  // a year and a bit later
  const l = JSON.parse(localStorage.getItem('whcoach_demo_homes'));
  const at = new Date(Date.now() - 366 * 864e5).toISOString();
  l[0].doc.at = at;
  l[0].doc.areas.forEach(a => (a.from = at));
  localStorage.setItem('whcoach_demo_homes', JSON.stringify(l));
  F.screen = 'sync';
  clearVisit();
  const j = F.job;
  F = freshVisit(j);
  F.t0 = Date.now();
  F.screen = 'step';
  F.vSuggested = true;
  F.data.v_lead = 'tuneup';
  F.data.v_health = VISIT_HEALTH.yes;
});
await go(s, 'assessment');
await tap(s, '[data-act=varea][data-m=wh]');
const then = await words(s, '#scLast');
check(
  'step 6 shows what was found last time',
  /Last time, \w+ \d+, \d{4}/.test(then) && then.includes('Plan for it') && then.includes('Rust on the fitting'),
  then
);
await shot(s, 'last-time');
await tap(s, '[data-act=scage]');
check('one tap for the age, a year later', (await s.evaluate(() => HH.bag('wh').age)) === 10, then);
await s.evaluate(() => (Object.assign(HH.bag('wh'), { type: 'gasTank', age: 1 }), (HH.bag('air').fType = 'm8')));
await go(s, 'findings');
const again = await words(s, '#scRows');
check(
  'what isn’t looked at keeps its rating and date',
  again.includes('Not checked today. From') && (await names(s)).length === 5,
  again
);
await tap(s, '[data-act=scshow]');
const repeat = await words(s);
check(
  'what got better',
  repeat.includes('Two areas are healthier than last time.') && repeat.includes('Last time: take care of it now'),
  repeat
);
await shot(s, 'healthier');

// ---------- a technician, on a phone ----------
const t = await visit('tech', { size: { width: 390, height: 844 }, lead: 'tuneup' });
await look(t);
await t.evaluate(() => (F.data.v_fixed = 'New capacitor, $245, and a full tune-up'));
await go(t, 'findings');
check(
  'a technician starts with what they fixed, without the price',
  (await t.inputValue('#scDid')) === 'New capacitor, , and a full tune-up' ||
    !(await t.inputValue('#scDid')).includes('245'),
  await t.inputValue('#scDid')
);
await go(t, 'options');
check(
  'the plan, then the repair',
  (await words(t)).includes('The repair, then the plan') && (await t.locator('#homePlan').count()) === 1
);
check(
  'fits a phone',
  await t.evaluate(
    () => document.querySelector('.ph-body').scrollWidth <= document.querySelector('.ph-body').clientWidth + 1
  )
);
await t.locator('#homePlan').evaluate(e => e.scrollIntoView());
await shot(t, 'phone');
check(
  'no price on the technician’s',
  !PRICE.test(
    await t.evaluate(
      () =>
        JSON.stringify(HOMECARD.doc('')) +
        HOMECARD.pdf()
          .raw()
          .replace(/stream[\s\S]*?DCT/g, '')
          .match(/\(.*\) Tj/g)
          .join('')
    )
  )
);
// a no to the health check
await t.evaluate(() => (F.data.v_health = VISIT_HEALTH.no));
await go(t, 'findings');
check(
  'no scorecard after a no',
  (await words(t)).includes('What they called about') && !(await t.locator('#scRows').count())
);
await go(t, 'options');
check('and no plan', !(await t.locator('#homePlan').count()));
await go(t, 'afteryes');
check(
  'and no PDF, and the next visit is still asked for',
  !(await t.locator('#scGive').count()) && (await t.locator('[data-fv=f_fu]').count()) === 1
);
check('and nothing to save', (await t.evaluate(() => HOMECARD.doc(''))) === null);

// ---------- signed in ----------
const TENANT = '11111111-0000-0000-0000-000000000001',
  OLD = `${TENANT}/22222222-0000-0000-0000-000000000002/scorecard-ins-abc.jpg`;
const live = async (setup, ctx) => {
  const p = await open({
    fake: true,
    ctx,
    init: `localStorage.setItem('whcoach_role', '"tech"'); localStorage.setItem('whcoach_demo_homes', JSON.stringify([{ ref: 'job:48213', t0: 1, doc: { at: '2026-01-01', areas: [{ k: 'ins', n: 'SAMPLE', l: 2, w: 'SAMPLE' }], plan: [] } }]));`,
    setup,
  });
  await p.evaluate(() => {
    P = visitSeed('tech');
    renderToday();
  });
  return p;
};
const form = async (p, last = 'Rivera') => {
  await p.click('[data-act=nvopen]');
  await p.fill('#nvJob', '48213');
  await p.click('[data-act=nvtype] >> nth=0');
  await p.fill('#nvLast', last);
  await p.fill('#nvCity', 'Mesa');
  await p.selectOption('#nvState', 'AZ');
  await p.click('[data-act=nvstart]');
  await p.waitForTimeout(400);
};
const inside = async p => {
  await p.evaluate(() => {
    VS.ensure();
    F.t0 = Date.now();
    F.screen = 'step';
    F.vSuggested = true;
    F.data.v_lead = 'duct';
    F.data.v_health = VISIT_HEALTH.yes;
    F.idx = 5;
    renderField();
  });
  await p.waitForTimeout(500);
};
const FOUND = [
  {
    ref: 'job:19877',
    name: 'Rivera',
    city: 'Mesa',
    job: '19877',
    why: 'Duct cleaning',
    at: '2026-01-10T17:00:00Z',
    by: 'Sam',
  },
];
const r = await live(`
  window.__rpc = {
    find_homes: () => ({ data: ${JSON.stringify(FOUND)}, error: null }),
    last_scorecard: () => ({ data: { doc: { v: 1, at: '2026-01-10T17:00:00Z', units: ['Upstairs', 'Downstairs'], areas: [
      { k: 'ins', n: 'Insulation and attic', l: 2, w: 'Thin over the back bedrooms.', s: false, from: '2026-01-10T17:00:00Z', photo: '${OLD}' },
      { k: 'wh', n: 'Water heater', l: 2, w: 'Rust on the fitting.', a: 9, from: '2026-01-10T17:00:00Z' } ],
      plan: [{ k: 'ins', c: 'later' }] }, at: '2026-01-10T17:00:00Z' }, error: null }),
  };`);
await form(r);
check(
  'a match is only suggested',
  (await words(r, '#homeAsk')).includes('Is it this home?') &&
    (await words(r, '#homeAsk')).includes('Rivera, Mesa · job 19877') &&
    !(await r.evaluate(() => window.__sb.calls.some(c => c[1] === 'last_scorecard'))),
  await words(r, '#homeAsk')
);
await shot(r, 'same-home');
await r.evaluate(async path => {
  const c = document.createElement('canvas');
  c.width = c.height = 50;
  window.__files = { [path]: await new Promise(f => c.toBlob(f, 'image/jpeg')) };
}, OLD);
await tap(r, '[data-act=homeyes]');
check('yes: the visit is on that home', (await r.evaluate(() => F.job.customerId)) === 'job:19877');
await inside(r);
check(
  'and its scorecard opens, with the photo',
  await r.evaluate(p => F.home && F.home.doc && /^data:image\/jpeg/.test(F.home.photos[p]), OLD)
);
check(
  'with the names of their systems',
  (await r.evaluate(() =>
    HH.units()
      .map(u => u.name)
      .join()
  )) === 'Upstairs,Downstairs'
);
check(
  'real visits ask for a real photo',
  await r.evaluate(() => {
    F.v = { at: curStep().id, area: 'wh' };
    renderField();
    return !document.querySelector('[data-act=mockphoto]') && !!document.querySelector('[data-file=v_ph_wh]');
  })
);
await look(r, { wh: { type: 'gasTank', age: 10, whFlags: ['rustTank'] }, elec: HOME.elec });
await go(r, 'findings');
check('no sample data when signed in', !(await words(r)).includes('SAMPLE'));
await r.evaluate(() => (VS.capture(), Backend.flush()));
await r.waitForTimeout(700);
const saved = await r.evaluate(() => ({
  iid: F.iid,
  files: Object.keys(window.__sb.files || {}),
  doc: (window.__sb.writes.filter(w => w.table === 'home_scorecards').pop() || { rows: [{}] }).rows[0],
  order: window.__sb.writes.map(w => w.table),
  visits: JSON.stringify(window.__sb.writes.filter(w => w.table !== 'home_scorecards')),
}));
check(
  'photos go in the company’s folder for this visit',
  saved.files.length === 2 &&
    saved.files.every(f => new RegExp(`^${TENANT}/${saved.iid}/scorecard-[a-z0-9-]+\\.jpg$`).test(f)),
  saved.files
);
const area = k => ((saved.doc.doc || {}).areas || []).find(a => a.k === k) || {};
check(
  'the scorecard is saved with this visit',
  saved.doc.interaction_id === saved.iid &&
    area('wh').photo === saved.files.find(f => f.includes('scorecard-wh')) &&
    area('wh').was === 2,
  saved.doc
);
check(
  'an area not checked today keeps its date and its photo',
  area('ins').from === '2026-01-10T17:00:00Z' &&
    area('ins').photo === OLD &&
    (saved.doc.doc.plan.find(i => i.k === 'ins') || {}).c === 'later',
  saved.doc
);
check('after the visit it belongs to', saved.order.indexOf('interactions') < saved.order.indexOf('home_scorecards'));
check(
  'no picture inside any row',
  !saved.visits.includes('data:image') && !JSON.stringify(saved.doc).includes('data:image')
);
const count = await r.evaluate(async () => {
  VS.capture();
  await Backend.flush();
  await new Promise(x => setTimeout(x, 300));
  return [
    window.__sb.writes.filter(w => w.table === 'home_scorecards').length,
    window.__sb.calls.filter(c => c[0] === 'upload').length,
  ];
});
check('saved once while nothing changes', count.join() === '1,2', count);

const no = await live(
  `window.__rpc = { find_homes: () => ({ data: [Object.assign(${JSON.stringify(FOUND[0])}, { ref: 'job:48213' })], error: null }) };`
);
await form(no);
await tap(no, '[data-act=homenew]');
check('no: a new home of its own', /^job:48213-\w+$/.test(await no.evaluate(() => F.job.customerId)));
await inside(no);
check(
  'and no earlier scorecard is opened',
  !(await no.evaluate(() => window.__sb.calls.some(c => c[1] === 'last_scorecard'))) &&
    !(await no.evaluate(() => F.home))
);
const fresh = await live('window.__rpc = { find_homes: () => ({ data: [], error: null }) };');
await form(fresh);
check(
  'no match: the visit starts',
  (await fresh.evaluate(() => F.job && F.job.customerId)) === 'job:48213' && (await fresh.locator('#phone').isVisible())
);
const down = await live(`window.__rpc = { find_homes: () => { throw new Error('Failed to fetch'); } };`);
await form(down);
check(
  'no signal: try again, or start without it',
  (await words(down, '#homeAsk')).includes('can’t be looked up right now')
);
await tap(down, '[data-act=homenew]');
check('and it starts', (await down.evaluate(() => F.job && F.job.id)) === '48213');

// ---------- the other templates ----------
const x = await visit('sales', { process: 'expertSeed' });
await x.evaluate(() => {
  F.idx = visibleSteps().findIndex(q => q.key === 'findings');
  renderField();
});
check(
  'The Expert in the Room is as it was',
  !(await x.locator('#scRows, #homePlan, #scGive').count()) && (await x.evaluate(() => HOMECARD.on())) === false
);

check('no errors', !errors.length, errors);
console.log(fails.length ? 'FAILED\n' + fails.join('\n') : `SCORECARD TESTS PASSED (${passed} checks)`);
await browser.close();
process.exit(fails.length ? 1 : 0);
