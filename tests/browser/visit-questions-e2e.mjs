// 0.51.0: the questions of The Whole-Home Visit on screen (upgrade 5).
//  - a duct cleaning call from "dust everywhere" through the bridge, every trade, one open door and back to the dust
//  - nothing moves past the bridge without a tap, and a no keeps the visit on their reason
//  - the areas nobody asked about always show, and come up in step 6
//  - safety first, the turnover prompt for technicians only, and no price in it
//  - tapping without recording, a phone, and the older template as it was
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const FIELD = 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const SHOT = process.env.SHOTS; // a folder: keeps a picture of each screen
const fails = [],
  errors = [];
let passed = 0;
const check = (name, ok, detail) => {
  if (ok) passed++;
  else fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 600));
};
/** A demo visit. o: {track, trades, size, lead, health, consent, process}. */
async function visit(o = {}) {
  const { track = 'tech', trades = { role: 'tech', trade: 'hvac' }, size = { width: 820, height: 1500 } } = o;
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: SHOT ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/emqx|hivemq|huggingface|jsdelivr/, r => r.abort());
  await page.addInitScript(
    ([tr, t]) => {
      localStorage.setItem('whcoach_role', JSON.stringify(tr));
      localStorage.setItem('whcoach_demo_trades', JSON.stringify(t));
    },
    [track, trades]
  );
  await page.goto(FIELD);
  await page.waitForTimeout(900);
  await page.evaluate(([t, x]) => Services.process.importPublished(x ? window[x]() : visitSeed(t)), [track, o.process]);
  await page.reload();
  await page.waitForTimeout(900);
  await page.click('[data-act=openjob] >> nth=0');
  await page.click('[data-act=start]');
  await page.waitForTimeout(300);
  await page.evaluate(
    ([lead, health, consent]) => {
      F.consent = consent;
      F.tx = [];
      F.timers.forEach(clearTimeout);
      if (lead) F.data.v_lead = lead;
      F.vSuggested = true;
      if (health) F.data.v_health = VISIT_HEALTH[health];
    },
    [o.lead === undefined ? 'duct' : o.lead, o.health === undefined ? 'yes' : o.health, o.consent || 'yes']
  );
  await go(page, 'discovery');
  return page;
}
const go = (page, key) =>
  page.evaluate(k => {
    F.v = null;
    F.idx = visibleSteps().findIndex(s => s.key === k);
    renderField();
  }, key);
const line = (page, sp, text) =>
  page.evaluate(
    ([s, t]) => {
      F.tx.push({ sp: s, text: t, at: '0:00' });
      renderField._keep = true;
      renderField();
    },
    [sp, text]
  );
const txt = async (page, sel) => {
  const l = page.locator('#phone ' + sel);
  return (await l.count()) ? (await l.first().textContent()).replace(/\s+/g, ' ').trim() : '';
};
const tap = (page, text) => page.locator('#phone button', { hasText: text }).first().click();
const now = page => txt(page, '#qeSubs li.now');
const title = page => txt(page, '.ph-head h2');
const shot = async (page, name) => {
  if (SHOT) await page.screenshot({ path: `${SHOT}/${name}.png` });
};
/** They answer, after the rep taps "Asked it". Returns the question that was asked. */
async function ask(page, answer) {
  const q = await txt(page, '#qeQ');
  await tap(page, 'Asked it');
  await line(page, 'H', answer);
  return q;
}

// ---------- the duct cleaning call ----------
const p = await visit();
check('starts with their reason', (await title(p)) === 'Start with their reason: duct cleaning', await title(p));
check('the lead card asks first', /think about the ducts/.test(await txt(p, '#qeQ')), await txt(p, '#qeQ'));
check('the rest of the home is held back', await p.locator('#askLater').count());
await ask(p, "There's dust everywhere.");
const climb = [];
for (const a of [
  'About two years.',
  "My son's allergies are worse every month.",
  'He sneezes all night.',
  "He'll keep missing school.",
  'He could sleep.',
]) {
  climb.push(await txt(p, '#qeLadder li.now'));
  if (climb.length === 4) await shot(p, 'reason');
  check('no bridge while the ladder is open', !/would it be ok/.test(await txt(p, '#qeCard')));
  await ask(p, a);
  if (await p.locator('#qeSay').count()) break;
}
check('Facts, Effect, Future, Fix', [...new Set(climb)].join() === 'Facts,Effect,Future,Fix', climb);
check(
  'then the bridge, in their words',
  /You said ‘dust everywhere\.’.*would it be ok if I asked/.test(await txt(p, '#qeSay p')),
  await txt(p, '#qeSay')
);
await shot(p, 'bridge');
await line(p, 'R', "While I'm here, would it be ok if I asked about a few other things in the home?");
await line(p, 'H', 'Sure, go ahead.');
check(
  'a yes is a tap, never a guess',
  (await now(p)) === 'The bridge' && (await p.locator('#qeSay').count()) === 1,
  await now(p)
);
await tap(p, 'They said yes');
check(
  'the home story is next',
  /home story 1 of 4/.test(await now(p)) && (await title(p)) === 'Their plans for the home',
  await now(p)
);
await shot(p, 'story');
const story = [];
for (const a of ['Eleven years.', "We're not going anywhere.", 'The roof.', 'The kitchen.'])
  story.push(await ask(p, a));
check('four questions about the home', /lived here.*stay.*replaced.*list/.test(story.join(' ')), story);
const order = [];
const says = {
  'Water heater': 'The hot water is a nightmare. It runs out before the second shower.',
  'Heating and cooling': "Upstairs is a little warmer, but it's fine.",
};
let door = '';
for (let i = 0; i < 12 && /Every trade|Open doors/.test(await now(p)); i++) {
  if (/Open doors/.test(await now(p))) {
    if (!door) {
      door = await title(p);
      await shot(p, 'door');
    }
    check('an open door comes before the next area', (await txt(p, '.v-area.now')) === '');
    await ask(p, 'It has been that way since winter.');
    continue;
  }
  const area = (await txt(p, '.v-area.now b')) || '?';
  order.push(area);
  check('a lead-in for each area', /Thanks, that helps\. Can I ask you about/.test(await txt(p, '#qeWhy')));
  if (area === 'Electrical') await shot(p, 'trades');
  await ask(p, says[area] || 'About the same.');
}
check(
  'every trade, in the duct cleaning order',
  order.join() === 'Heating and cooling,Insulation,Electrical,Water heater,Water quality,Plumbing',
  order
);
check('one open door, on the water heater', door === 'They opened a door: water heater', door);
const back = await txt(p, '#qeSay p');
check(
  'back to the dust first, then the hot water',
  /^“You called about the duct cleaning, and you said ‘dust everywhere\.’ You also told me ‘the hot water is a nightmare\.’ Did I get that right\?”$/.test(
    back
  ),
  back
);
check('all areas are asked', /All asked/.test(await txt(p, '#askAreas')));
await shot(p, 'back');
await tap(p, 'Not quite');
check('"Not quite" asks what you missed', (await txt(p, '#qeQ')) === 'What did I miss?', await txt(p, '#qeQ'));
await ask(p, 'The dust is the main thing.');
await tap(p, 'They said yes');
check(
  'then what matters most',
  (await txt(p, '#qeQ')) === 'Of those, which matters most to you?',
  await txt(p, '#qeQ')
);
await ask(p, 'The dust.');
check(
  'technicians get no Qualify questions',
  /took a look at the home/.test(await txt(p, '#qeQ')),
  await txt(p, '#qeQ')
);
const ticks = await p.evaluate(() =>
  ['e_ladder', 'e_mustasks', 'v_home_story', 'e_summary'].filter(k => F.data[k] !== 'done')
);
check('the checklist ticks itself', !ticks.length, ticks);
const saved = await p.evaluate(() => [JSON.stringify(F.data.v_q), JSON.stringify(F.data.v_talk)]);
check('the taps hold no words of theirs', !/dust everywhere|nightmare|shower/.test(saved.join()), saved);

// ---------- the demo homeowner ----------
const h = await visit();
await tap(h, 'Asked it');
await h.waitForTimeout(3000);
check(
  'in the demo, they answer what was asked',
  /dust everywhere/.test(await txt(h, '#qeSaid')),
  await txt(h, '#qeCard')
);
await h.evaluate(() => (F.job.demo = false));
await tap(h, 'Asked it');
await h.waitForTimeout(3000);
check('never on a real job', await h.evaluate(() => F.tx.length === 1));

// ---------- step 6 ----------
const w = await visit();
await tap(w, 'They’re done talking about this');
check('done talking brings up the bridge', (await now(w)) === 'The bridge', await now(w));
await tap(w, 'They said yes');
await line(w, 'H', 'Our faucets drip all night too.');
await w.evaluate(() => {
  QEUI.state().st.asked.push('x5.01', 'x5.02', 'x5.110', 'x5.111');
  QEUI.state().sug = null;
  renderField();
});
check('what they brought up counts', await w.locator('.v-area.talked[data-m=plumb]').count());
await w.click('.v-area[data-m=ins]');
check('a tap marks an area as talked about', await w.locator('.v-area.talked[data-m=ins]').count());
await w.click('.v-area[data-m=ins]');
check('and a second tap takes it back', await w.locator('.v-area.left[data-m=ins]').count());
await tap(w, 'Finish the rest during the walk');
check(
  'the walk is next, and what is left still shows',
  /Heating and cooling.*will come up/.test(await txt(w, '#askWalk')),
  await txt(w, '#askWalk')
);
await go(w, 'assessment');
await w.click('[data-act=varea][data-m=water]');
check(
  'an area nobody asked about shows its question',
  /You haven’t asked about this yet.*water in your home/.test(await txt(w, '#areaAsk')),
  await txt(w, '#areaAsk')
);
await shot(w, 'walk');
await w.click('#areaAsk [data-act=vaskhere]');
await line(w, 'H', 'It tastes like chlorine.');
check(
  'then their answer shows instead',
  /tastes like chlorine/.test(await txt(w, '#areaSaid')),
  await txt(w, '#areaSaid')
);
await w.click('[data-act=varea][data-m=""]');
await w.click('[data-act=varea][data-m=elec]');
await w.click('#areaAsk [data-act=vaskskip]');
check('it can be skipped', !(await w.locator('#areaAsk').count()));
await w.click('[data-act=varea][data-m=""]');
await w.click('[data-act=varea][data-m=plumb]');
check(
  'an area they talked about shows their words',
  /faucets drip all night/.test(await txt(w, '#areaSaid')),
  await txt(w, '#areaSaid')
);

// ---------- a no ----------
const n = await visit({ health: 'no' });
check('a no to the health check keeps two stages', (await n.locator('#qeSubs li').count()) === 2);
check(
  'and says so',
  /They said no to the health check/.test(await txt(n, '#askOnly')) && /^Stay on/.test(await title(n))
);
await shot(n, 'nocheck');
await n.evaluate(() => {
  F.data.e_ladder = 'done';
  renderField();
});
check(
  'no bridge after a no',
  !/would it be ok if I asked/.test(await txt(n, '.ph-body')) && (await now(n)) === 'Back to their reason',
  await now(n)
);
const b = await visit();
await tap(b, 'They’re done talking about this');
await tap(b, 'They said no');
check(
  'a no to the bridge goes back to their reason',
  (await now(b)) === 'Back to their reason' && (await b.locator('#askNo').count()) === 1,
  await now(b)
);
check(
  'their yes to the health check stays',
  await b.evaluate(() => VISIT.health() === 'yes' && VISIT.areas().length === 7)
);
await tap(b, 'They changed their mind');
check('they can change their mind', /home story/.test(await now(b)), await now(b));

// ---------- safety first ----------
const s = await visit({ lead: 'repair' });
await line(s, 'H', 'It stopped cooling. The AC quit last night and my mother is here.');
check(
  'no cooling comes first',
  /They have no cooling.*my mother is here/.test(await txt(s, '#askHold')) &&
    (await title(s)) === 'Take care of this first',
  await txt(s, '#askHold')
);
check('questions about the problem keep coming', (await txt(s, '#qeQ')).length > 5, await txt(s, '#qeCard'));
await shot(s, 'safety');
await tap(s, 'They’re done talking about this');
check('the bridge waits', !(await s.locator('#qeSay').count()), await txt(s, '#qeCard'));
await tap(s, 'It’s handled');
check('until it is handled', (await now(s)) === 'The bridge', await now(s));
await line(s, 'H', 'There is a burning smell by the panel.');
check('and anything unsafe holds it again', /may not be safe/.test(await txt(s, '#askHold')));
await tap(s, 'That’s not what they meant');
check('which one tap clears', !(await s.locator('#askHold').count()));

// ---------- the turnover prompt ----------
const t = await visit();
await line(t, 'H', 'What would a new one run me?');
const card = await txt(t, '#askTurn');
check(
  'a technician is told to set up a salesperson',
  /What would a new one run me\?.*real answer, not a guess/.test(card) && !/\$\s?\d/.test(card),
  card
);
await shot(t, 'turnover');
await tap(t, 'Save it for step 8');
check('it is saved once', !(await t.locator('#askTurn').count()));
await go(t, 'options');
check(
  'and waits in step 8 with their question',
  /They asked what a new one costs/.test(await txt(t, '#turnover')) &&
    (await t.inputValue('#fv-v_turn_words')) === 'What would a new one run me?',
  await txt(t, '#turnover')
);
await shot(t, 'step8');
await go(t, 'close');
await t.evaluate(() => {
  F.data.v_repairs = [{ id: 'r1', name: 'Compressor', note: '' }];
  F.data.v_price = { r1: TurnoverRules.get().repair_limit };
  renderField();
});
const big = await txt(t, '#askTurn');
check(
  'a repair at the limit brings it up, without the price',
  /This repair is a big one/.test(big) && !/\d,\d{3}/.test(big),
  big
);
await tap(t, 'Set it up in step 8');
check('and goes to step 8', /This repair is a big one/.test(await txt(t, '#turnover')), await txt(t, '#turnover'));
const sale = await visit({ track: 'sales', trades: { role: 'sales', trades: [] }, lead: 'replace' });
await line(sale, 'H', 'What would a new one run me?');
check('a salesperson never sees it', !(await sale.locator('#askTurn').count()));

// ---------- tapping, a phone, and the older template ----------
const m = await visit({ consent: 'no', size: { width: 390, height: 1500 }, lead: 'plumbing' });
check(
  'a question that asks two things comes in two',
  (await txt(m, '#qeQ')) === 'What happened?',
  await txt(m, '#qeQ')
);
await tap(m, 'Asked it');
await m.locator('#phone [data-act=qetap][data-k=vivid_word]').click();
check('the second half follows', /What have you had to do about it\?/.test(await txt(m, '#qeQ')), await txt(m, '#qeQ'));
for (let i = 0; i < 6 && !(await m.locator('#qeSay').count()); i++) {
  await tap(m, 'Asked it');
  await m.locator('#phone [data-act=qetap][data-k=number]').click();
}
check(
  'tapping reaches the bridge without a recording',
  /While I’m here/.test(await txt(m, '#qeSay p')),
  await txt(m, '#qeCard')
);
await tap(m, 'They said yes');
await shot(m, 'phone');
const wide = await m.evaluate(
  () => document.querySelector('#phone').scrollWidth - document.querySelector('#phone').clientWidth
);
check('nothing runs off a phone', wide <= 0, wide);
const small = await m.evaluate(() =>
  [...document.querySelectorAll('#qeCard .qe-acts .btn, #qeCard .v-two .btn, .v-area, #askAreas .btn')]
    .filter(x => x.getBoundingClientRect().height < 52)
    .map(x => x.textContent)
);
check('buttons are big enough to tap', !small.length, small);
const x = await visit({
  track: 'sales',
  trades: { role: 'sales', trades: [] },
  process: 'expertSeed',
  lead: null,
  health: null,
});
check(
  'the older template keeps its own stages and card',
  /Current situation|Situation/.test(await txt(x, '#qeSubs')) && !(await x.locator('#askAreas, #askLater').count()),
  await txt(x, '#qeSubs')
);

await browser.close();
console.log(`${passed} passed, ${fails.length} failed`);
if (errors.length) console.log('PAGE ERRORS', errors.slice(0, 5));
if (fails.length || errors.length) {
  console.log(fails.join('\n'));
  process.exit(1);
}
console.log('ALL WHOLE-HOME VISIT QUESTION CHECKS PASSED');
