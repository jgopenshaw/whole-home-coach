// Answers from the conversation: spoken lines fill the right boxes (tech and sales tracks).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const out = {},
  fails = [];
async function open(track) {
  const page = await (await browser.newContext({ viewport: { width: 420, height: 860 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.g/, r => r.abort());
  await page.goto('http://localhost:8765/');
  await page.evaluate(t => localStorage.setItem('whcoach_role', JSON.stringify(t)), track);
  await page.reload();
  await page.waitForTimeout(900);
  await page.click('[data-act=openjob] >> nth=0');
  await page.waitForSelector('[data-act=start]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(300);
  return { page, errors };
}
const go = (page, pred) =>
  page.evaluate(p => {
    const i = visibleSteps().findIndex(new Function('s', 'return ' + p));
    F.idx = i;
    renderField();
    return curStep().title;
  }, pred);
const say = (page, t) =>
  page.evaluate(t => {
    const r = AutoFill.line(t);
    renderField();
    return r;
  }, t);
const canon = v =>
  JSON.stringify(v, (k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map(k => [k, x[k]])
        )
      : Array.isArray(x)
        ? [...x].sort()
        : x
  );
function expect(name, got, want) {
  const ok = canon(got) === canon(want);
  if (!ok) fails.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
  out[name] = got;
}

{
  const { page, errors } = await open('tech');
  await go(page, "s.hh==='air'");
  await say(page, 'This is a two story home, about twenty four hundred square feet.');
  expect('home', await page.evaluate(() => ({ ...HH.home() })), { sqft: 2400, stories: '2' });
  await say(page, "You've got a fiberglass filter and it's pretty dirty.");
  await say(page, "Inside the return it's heavy, matted dust, and the blower wheel is dusty. We have two dogs.");
  expect('air', await page.evaluate(() => HH.bag('air')), {
    fType: 'fiberglass',
    fCond: 'dirty',
    plenum: 'heavy',
    blower: 'dusty',
    airFlags: ['pets'],
  });
  await go(page, "s.hh==='water'");
  await say(page, 'Your water tested at seventeen grains, and TDS is six hundred forty ppm.');
  await say(page, "There's no softener at all.");
  expect('water', await page.evaluate(() => HH.bag('water')), { hard: 17, tds: 640, soft: 'none' });
  await go(page, "s.hh==='wh'");
  await say(page, "It's a gas tank, eleven years old, and it pops and rumbles when it heats.");
  expect('wh', await page.evaluate(() => HH.bag('wh')), { type: 'gasTank', age: 11, whFlags: ['rumble'] });
  await go(page, "s.hh==='elec'");
  await say(
    page,
    "Siemens panel, about twenty four years old, 125 amp service. There's no surge protector, and the lights dim when the AC kicks on."
  );
  expect('elec', await page.evaluate(() => HH.bag('elec')), {
    brand: 'siemens',
    age: 24,
    amps: '125',
    surge: 'no',
    elFlags: ['flicker'],
  });
  // typed answers are never overwritten
  await page.fill('[data-hhf=elec][data-k=age]', '30');
  await page.dispatchEvent('[data-hhf=elec][data-k=age]', 'change');
  await say(page, 'Actually it might be twenty years old.');
  expect('typedKept', await page.evaluate(() => HH.bag('elec').age), 30);
  // Pod Coach checks with readings
  await go(page, "s.id==='s_indoor'");
  await say(page, 'Blower capacitor is reading five point nine microfarads.');
  await say(page, "The condensate drain is slow, there's algae at the trap.");
  expect(
    'checks',
    await page.evaluate(() => {
      const ids = Object.keys(F.data).filter(k => /^c_|f_/.test(k));
      const r = {};
      for (const s of visibleSteps())
        for (const f of s.fields)
          if (F.data[f.id] && f.type === 'check')
            r[f.label] = F.data[f.id].r + (F.data[f.id].v ? ' ' + F.data[f.id].v : '');
      return r;
    }),
    { 'Blower motor run capacitor': 'fail 5.9', 'Condensate drain': 'fail' }
  );
  out.badge = await page.locator('.pill.ai:has-text("Heard")').count();
  await page.screenshot({ path: '/tmp/shots/af-tech.png', fullPage: true });
  out.techErrors = errors;
}

{
  const { page, errors } = await open('sales');
  await go(page, "s.hh==='hvac'");
  await say(page, 'Downstairs is a heat pump, R-410A, about fourteen years old, a three ton.');
  await say(page, "The condenser coil is packed with dirt and it's not keeping up in the afternoon.");
  expect('hvac', await page.evaluate(() => HH.bag('hvac')), {
    sysType: 'hp',
    refrig: 'r410',
    age: 14,
    tons: '3',
    vis: ['noCool', 'coilDirty'],
  });
  await go(page, "s.hh==='ins'");
  await say(page, 'Blown fiberglass, about six inches here, seven inches over there, and five inches by the hatch.');
  expect('ins', await page.evaluate(() => HH.bag('ins')), { type: 'bfg', d1: 6, d2: 7, d3: 5 });
  // suggest mode: nothing changes until Use
  await page.evaluate(() => AutoFill.setMode('suggest'));
  await go(page, "s.hh==='load'");
  await say(page, "We've got nine foot ceilings and dual pane windows.");
  const before = await page.evaluate(() => ({ ...HH.bag('load') }));
  await page.click('[data-af=use] >> nth=0');
  await page.waitForTimeout(100);
  expect(
    'suggest',
    { before, after: await page.evaluate(() => ({ ...HH.bag('load') })) },
    { before: {}, after: { ht: '9' } }
  );
  await page.screenshot({ path: '/tmp/shots/af-suggest.png', fullPage: true });
  await page.evaluate(() => AutoFill.setMode('off'));
  await say(page, 'The house is pretty leaky.');
  expect('off', await page.evaluate(() => HH.bag('load').tight || null), null);
  out.salesErrors = errors;
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
