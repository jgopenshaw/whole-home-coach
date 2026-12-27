// The Expert in the Room, 0.43.0: the Question Engine on that template's steps.
//  - field: step 4 shows "Say this" with "Then ask", Said it and Skip, before anything is captured; the "three
//    things" key line shows too; Discovery shows its sub-stages and moves through them; the office call shows only
//    once price is the only open question, with its chip and reminder; other templates look as before
//  - console (demo): the whole-home must-asks switch is on Discovery only, off by default, saved, and kept when the
//    Question coach is turned off and on or its stage changes
//  SHOTS=<folder> also saves the screenshots used in the pull request.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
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
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
/** By position, not by element: the visit card is drawn again while a visit runs. */
const shot = async (p, sel, name) => {
  if (!SHOTS) return;
  const clip = await p.evaluate(sel => {
    const el = document.querySelector(sel);
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX - 12, y: r.y + scrollY - 12, width: r.width + 24, height: r.height + 24 };
  }, sel);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, clip, fullPage: true });
};

/* ---------- 1. field ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: SHOTS ? 2 : 1 });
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
  await p.waitForTimeout(400);

  // another template: as before
  const other = await p.evaluate(() => ({
    subs: !!document.querySelector('#qeSubs'),
    say: !!document.querySelector('#qeSay'),
    expert: F.qe && F.qe.st.expert,
  }));
  check(
    'another template has no sub-stages, no scripted card and no expert rules',
    !other.subs && !other.say && !other.expert,
    other
  );

  const open = (id, data) =>
    p.evaluate(
      ([id, data]) => {
        P = expertSeed();
        F.data = data || {};
        F.tx = [];
        F.qe = null;
        F.consent = 'yes';
        F.idx = visibleSteps().findIndex(s => s.id === id);
        renderField();
      },
      [id, data]
    );
  const hear = (sp, text) =>
    p.evaluate(
      ([sp, text]) => {
        F.tx.push({ sp, text, at: Date.now() });
        renderField();
      },
      [sp, text]
    );
  const card = () =>
    p.evaluate(() => {
      const t = s => (document.querySelector(s) || {}).textContent || '';
      return {
        q: t('#qeQ'),
        say: t('#qeSay p'),
        then: t('#qeSay .qe-then'),
        wait: !!document.querySelector('#qeWait'),
        chip: t('#qeChip'),
        note: t('#qeNote'),
        head: t('#qeCard .eyebrow'),
        subs: [...document.querySelectorAll('#qeSubs li')].map(l => l.textContent),
        now: t('#qeSubs li.now'),
        dots: !!document.querySelector('#qeCard .qp-dots'),
        raw: /\{\{|\}\}|undefined/.test(document.querySelector('#qeCard').innerText),
      };
    });

  // step 4
  await open('x_contract');
  let c = await card();
  check(
    'step 4: the three things show as "Say this", with nothing captured',
    /three things/.test(c.say) &&
      c.then === "Then ask: Does that sound like what you're looking for too?" &&
      !c.q &&
      !c.raw,
    c
  );
  const kl = await p.evaluate(() => document.querySelector('.keylines').innerText);
  check(
    'step 4: the three things key line is not held back',
    /do we have the right solution, and is the price fair/.test(kl) && !/top pain/.test(kl),
    kl
  );
  const small = await p.evaluate(() =>
    [...document.querySelectorAll('#qeCard button')]
      .map(b => Math.round(b.getBoundingClientRect().height))
      .filter(h => h < 52)
  );
  check('every button on the card is at least 52 px tall', !small.length, small);
  await shot(p, '#qeCard', 'field-say-this');
  await p.click('[data-act=qepass]');
  c = await card();
  check('Skip moves to the next line', /pick an install date/.test(c.say) && /Fair enough\?/.test(c.then), c);
  await p.click('#qeSay [data-act=qeasked]');
  c = await card();
  check('Said it waits for the homeowner', c.wait && !c.say, c);
  await hear('H', 'Sure, that is fair.');
  c = await card();
  check('then the next question of the step', /How much time do you have set aside/.test(c.q) && !c.raw, c);
  await open('x_contract');
  check(
    'the live monitor gets the line and its question',
    /is the price fair\. Does that sound/.test((await p.evaluate(() => QEUI.snap())).q)
  );

  // step 5
  await open('x_discovery');
  c = await card();
  check(
    'Discovery starts in Situation, with the strip and no must-ask dots',
    c.subs.length === 6 && c.now === 'Situation' && c.subs[1] === 'Must-asks 0 of 5' && !c.dots && !c.raw,
    c
  );
  await p.evaluate(() => {
    F.data.e_situation = 'done';
    renderField();
  });
  c = await card();
  check(
    'ticking Situation moves the question to the must-asks',
    c.now === 'Must-asks 0 of 5' && /Situation ✓/.test(c.subs[0]),
    c
  );
  for (const [r, h] of [
    ['How has the system been treating you this past summer?', 'It runs all day.'],
    ['How much dust do you notice building up between cleanings?', 'Not much.'],
    ['How do you feel about your summer power bills?', 'They are what they are.'],
    ['Where in the home is it uncomfortable?', "My daughter's bedroom is like an oven."],
  ]) {
    await hear('R', r);
    await hear('H', h);
  }
  c = await card();
  check(
    'a door they open goes to the ladder at once, and the count keeps up',
    c.now === 'The ladder' && c.subs[1] === 'Must-asks 4 of 5' && /daughter/.test(c.q),
    c
  );
  await shot(p, '#qeCard', 'field-substages');

  // step 11
  const yes = { e_yes_company: 'Yes', e_yes_solution: 'Yes' };
  await open('x_objections', yes);
  c = await card();
  check('step 11 waits for an objection', !c.q && !c.say && /Keep listening/.test(await p.innerText('#qeCard')), c);
  await hear('H', 'That is more than we wanted to spend, too expensive.');
  const ask = async answer => {
    await p.click('#qeCard [data-act=qeasked]');
    if (answer) await hear('H', answer);
    return card();
  };
  c = await card();
  check(
    'price: first find out if it is the money',
    /So is it the money\?/.test(c.q) && /Price: Identify/.test(c.head),
    c
  );
  c = await ask('Yes, it is the price.');
  check('then what the gap is', /the total, the monthly/.test(c.q), c);
  c = await ask('The monthly.');
  check(
    'then isolate it, with no office call yet',
    /what else would keep you/.test(c.q) && /Price: Isolate/.test(c.head) && !c.note,
    c
  );
  c = await ask('Nothing else, just the price.');
  check('then resolve it', /lower monthly or a lower total/.test(c.q) && !c.note, c);
  c = await ask('A lower monthly.');
  check('then ask again', /get on the calendar/.test(c.q) && !c.note, c);
  c = await ask('Maybe.');
  check(
    'then the office call: first the line to say, with the reminder',
    /given all the promotions/.test(c.say) && !c.then && /real and within your company’s rules/.test(c.note),
    c
  );
  c = await ask();
  check(
    'a line with no question after it goes straight on, and the office call has its chip',
    /^Mind if I call the office to see/.test(c.q) &&
      c.chip === 'Price is the only open question' &&
      /real and within your company’s rules/.test(c.note),
    c
  );
  await shot(p, '#qeCard', 'field-office-call');
  await open('x_objections', {
    e_yes_company: 'Yes',
    e_yes_solution: 'No: go back to findings and options',
    e_obj_q: 'The price',
    e_isolate: 'done',
  });
  const seen = await p.evaluate(() => {
    const list = [];
    for (let i = 0; i < 20 && F.qe && F.qe.sug; i++) {
      list.push(F.qe.sug.question);
      QEUI.skip();
    }
    return list;
  });
  check(
    'no office call while the solution is a no',
    seen.length > 1 && !seen.some(q => /Mind if I|promotions/.test(q)),
    seen
  );
  await ctx.close();
}

/* ---------- 2. console ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('console: ' + e));
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(900);
  const sel = key =>
    p.evaluate(key => {
      setView('builder');
      B = LIB.list.find(t => t.id === 'tpl_expert');
      LIB.editing = B.id;
      V.sel = B.steps.find(s => s.key === key).id;
      renderBuilder();
    }, key);
  const step = () => p.evaluate(() => bStep(V.sel).qe);
  await sel('contract');
  check('no whole-home switch on another step', !(await p.$('#qeWhole')));
  await sel('discovery');
  const btn = '#qeWhole [data-act=qebwhole]';
  check(
    'Discovery: the switch is there and off',
    (await p.textContent(btn)) === 'Off' && !(await step()).wholeHome,
    await step()
  );
  check('the five must-asks are listed', (await p.locator('#qeBuild .qeb-must li').count()) === 5);
  await shot(p, '#qeBuild', 'builder-switch-off');
  await p.click(btn);
  check(
    'on: saved on the step, and the four extra must-asks show',
    (await p.textContent(btn)) === 'On' &&
      (await step()).wholeHome === true &&
      (await p.locator('#qeWhole .qeb-must li').count()) === 4,
    await step()
  );
  await shot(p, '#qeBuild', 'builder-switch-on');
  await p.click('#qeBuild [data-act=qebon]');
  await p.click('#qeBuild [data-act=qebon]');
  await p.click('#qeBuild [data-k=outcome]');
  check('no switch when the step asks another kind of question', !(await p.$('#qeWhole')));
  await p.click('#qeBuild [data-k=uncover]');
  check(
    'turning the coach off and on, or changing its stage, keeps the switch',
    (await step()).wholeHome === true,
    await step()
  );
  await p.reload();
  await p.waitForTimeout(900);
  await sel('discovery');
  check('it is still on after a reload', (await step()).wholeHome === true, await step());
  await ctx.close();
}
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
await browser.close();
if (fails.length) {
  console.log('FAILED:\n - ' + fails.join('\n - '));
  process.exit(1);
}
console.log('ALL EXPERT QUESTION TESTS PASSED');
