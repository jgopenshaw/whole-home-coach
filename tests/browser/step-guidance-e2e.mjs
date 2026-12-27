// Expert in the Room, PR 4: step guidance on the phone and in the builder.
//  - field: earns chips; key lines under the next question; a line needing the homeowner's words waits (with a note)
//    until they are captured, then shows them in blue; "If they say" replies get a label; company details still show
//    their value or a "Fill this in" marker; a live placeholder not captured shows its name, never "Fill this in";
//    everything is escaped; "Why this step works" folds, keeps its state across steps; steps with no guidance show none
//  - console (demo): the Step guidance card edits every field (part, builds, purpose, why it works, key lines with
//    Insert at the caret, check-in, watch-outs, captures); an empty step offers "Add step guidance";
//    Company details and the approved facts editor say which details the AI uses
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 700);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());

/* ---------- 1. field ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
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

  // a built-in step with no guidance shows none
  const none = await p.evaluate(() => ({
    kl: !!document.querySelector('.keylines'),
    why: !!document.querySelector('.why'),
    earns: !!document.querySelector('.earns'),
  }));
  check('a step with no guidance shows no key lines, no fold and no chips', !none.kl && !none.why && !none.earns, none);

  // the Expert template, step 2
  const r1 = await p.evaluate(() => {
    P = expertSeed();
    F.data = {};
    F.idx = visibleSteps().findIndex(s => s.id === 'x_arrive');
    renderField();
    const kl = document.querySelector('.keylines');
    return {
      earnsOn: [...document.querySelectorAll('.earns .earn.on')].map(e => e.textContent),
      earnsAll: document.querySelectorAll('.earns .earn').length,
      lines: [...kl.querySelectorAll('li')].map(l => l.innerText),
      held: (kl.querySelector('.kl-held') || {}).textContent || '',
      when: (kl.querySelector('.kl-when') || {}).textContent || '',
      raw: /\{\{|\}\}/.test(document.body.innerText),
      afterQ: !!document.querySelector('.qe-card, .qecard')
        ? document.querySelector('.qe-card, .qecard').compareDocumentPosition(kl) & Node.DOCUMENT_POSITION_FOLLOWING
        : 1,
    };
  });
  check(
    'step 2 shows which question it builds',
    r1.earnsAll === 3 && r1.earnsOn.length === 1 && r1.earnsOn[0] === 'Right company',
    r1
  );
  check(
    'key lines show, and the play-back line waits until the three reasons are captured',
    r1.lines.length === 7 &&
      !r1.lines.some(l => /So you invited us because/.test(l)) &&
      r1.held ===
        '1 more line appears once you capture their first reason, their second reason and their third reason.' &&
      !r1.raw,
    r1
  );
  check('an “If they say” reply gets a label', r1.when === 'If they say “It depends on your price”', r1.when);
  check('key lines come after the next question card', !!r1.afterQ, r1.afterQ);

  // capture the reasons: the line appears with their words in blue
  const r2 = await p.evaluate(() => {
    F.data.e_reason1 = 'You were recommended by our neighbor';
    F.data.e_reason2 = 'Your techs are your own employees';
    renderField();
    const stillHeld = (document.querySelector('.kl-held') || {}).textContent || '';
    F.data.e_reason3 = 'You showed up <b>on time</b>';
    renderField();
    const kl = document.querySelector('.keylines');
    const li = [...kl.querySelectorAll('li')].find(l => /So you invited us because/.test(l.innerText));
    return {
      stillHeld,
      n: kl.querySelectorAll('li').length,
      blue: li ? [...li.querySelectorAll('.theirwords')].map(b => b.textContent) : [],
      held: !!kl.querySelector('.kl-held'),
      injected: !!(li && li.querySelector('.theirwords b')),
    };
  });
  check(
    'two of three reasons: still waiting, and the note names only the missing one',
    r2.stillHeld === '1 more line appears once you capture their third reason.',
    r2.stillHeld
  );
  check(
    'all three captured: the line shows their words in blue, escaped',
    r2.n === 8 && !r2.held && r2.blue.length === 3 && r2.blue[2] === 'you showed up <b>on time</b>' && !r2.injected,
    r2
  );

  // company details and live placeholders elsewhere in the step; escaping of line text
  const r3 = await p.evaluate(() => {
    const s = curStep();
    s.keyLines = [
      'We are {{company_name}}. Most homes come in around {{price_range_typical}}.',
      '<img src=x onerror="window.__x=1"> plain words',
    ];
    s.goal = 'Tie it to {{top_pain}}.';
    renderField();
    const kl = document.querySelector('.keylines');
    return {
      first: kl.querySelector('li').innerText,
      marker: !!kl.querySelector('[data-act=fillin][data-k=price_range_typical]'),
      img: !!kl.querySelector('img'),
      second: kl.querySelectorAll('li')[1].textContent,
      goal: document.querySelector('.goal').innerText,
      goalWait: (document.querySelector('.goal .ph-wait') || {}).textContent || '',
      goalMarker: !!document.querySelector('.goal .fillin'),
    };
  });
  check(
    'company details in key lines: the value, or a “Fill this in” marker',
    /Demo Home Services/.test(r3.first) && r3.marker,
    r3
  );
  check(
    'key line text is escaped',
    !r3.img && r3.second === '<img src=x onerror="window.__x=1"> plain words' && !(await p.evaluate(() => window.__x)),
    r3
  );
  check(
    'a live placeholder not captured yet shows its name in grey, never a “Fill this in” marker',
    r3.goalWait === 'their top pain' && !r3.goalMarker,
    r3
  );

  // Why this step works: folded, opens, keeps its state on the next step
  const r4 = await p.evaluate(() => {
    P = expertSeed();
    F.idx = visibleSteps().findIndex(s => s.id === 'x_arrive');
    F.whyOpen = false;
    renderField();
    const w = document.querySelector('.why');
    return {
      closedParts: w.querySelectorAll('.why-part').length,
      expanded: w.querySelector('.why-toggle').getAttribute('aria-expanded'),
      h: w.querySelector('.why-toggle').getBoundingClientRect().height,
      last: w === document.querySelector('.ph-body').lastElementChild,
    };
  });
  check(
    '“Why this step works” is folded at the bottom of the step, with a full-size tap target',
    r4.closedParts === 0 && r4.expanded === 'false' && r4.h >= 52 && r4.last,
    r4
  );
  await p.click('[data-act=whytoggle]');
  await p.waitForTimeout(150);
  const r5 = await p.evaluate(() => {
    const w = document.querySelector('.why');
    return {
      heads: [...w.querySelectorAll('.why-part > b')].map(b => b.textContent),
      watch: w.querySelectorAll('ul li').length,
      dt: [...w.querySelectorAll('dt')].map(d => d.textContent),
      expanded: w.querySelector('.why-toggle').getAttribute('aria-expanded'),
      text: w.innerText,
    };
  });
  check(
    'opened: purpose, why it works, watch-outs and the check-in for all three questions',
    r5.expanded === 'true' &&
      r5.heads.join('|') === 'Purpose|Why it works|Watch out for|Check-in: what a yes looks like here' &&
      r5.watch === 3 &&
      r5.dt.join('|') === 'Right company|Right solution|Fair price' &&
      /People believe what they say/.test(r5.text),
    r5
  );
  await p.screenshot({ path: '/tmp/shots/step-guidance-field.png', fullPage: true });
  await p.click('[data-act=next]');
  await p.waitForTimeout(200);
  const r6 = await p.evaluate(() => ({
    title: curStep().title,
    open: document.querySelector('.why .why-toggle').getAttribute('aria-expanded'),
  }));
  check('the fold stays open on the next step', r6.title === 'Introduction' && r6.open === 'true', r6);

  // every Expert step opens with no raw placeholders, captured or not
  const r7 = await p.evaluate(() => {
    P = expertSeed();
    const bad = [];
    for (const data of [{}, null]) {
      F.data = {};
      if (data === null) P.steps.forEach(s => s.fields.forEach(f => f.demo && (F.data[f.id] = f.demo)));
      visibleSteps().forEach((s, i) => {
        F.idx = i;
        renderField();
        if (/\{\{|\}\}/.test(document.body.innerText)) bad.push(s.key);
      });
    }
    return bad;
  });
  check('every Expert step, empty or filled in, shows no raw {{...}}', !r7.length, r7);
  await ctx.close();
}

/* ---------- 2. console: builder ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('console: ' + e));
  p.on('dialog', d => d.accept());
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(900);
  await p.click('#tab-builder');
  await p.waitForTimeout(400);
  // a step with no guidance offers to add it
  const empty = await p.evaluate(() => ({
    btn: !!document.querySelector('#guideBuild [data-act=gopen]'),
    fields: document.querySelectorAll('#guideBuild [data-g]').length,
  }));
  check('a step with no guidance shows only “Add step guidance”', empty.btn && empty.fields === 0, empty);
  await p.click('#guideBuild [data-act=gopen]');
  await p.waitForTimeout(150);
  check('“Add step guidance” opens the card', (await p.locator('#guideBuild [data-g=purpose]').count()) === 1);

  await p.evaluate(() => {
    ACT.tedit({ dataset: { id: EXPERT_ID } });
    ACT.sel({ dataset: { sid: 'x_arrive' } });
  });
  await p.waitForTimeout(200);
  const shown = await p.evaluate(() => ({
    part: document.querySelector('#g-part').value,
    on: [...document.querySelectorAll('#guideBuild [data-act=gearn][aria-pressed=true]')].map(b => b.textContent),
    purpose: document.querySelector('#g-purpose').value,
    lines: document.querySelectorAll('#guideBuild [data-gkl]').length,
    ci: document.querySelector('#gci-q1').value,
    watch: document.querySelector('#g-watch').value.split('\n').length,
  }));
  check(
    'the card shows the step’s guidance',
    shown.part === 'Earn trust' &&
      shown.on.join() === 'Right company' &&
      /strongest proof/.test(shown.purpose) &&
      shown.lines === 8 &&
      /in their words/.test(shown.ci) &&
      shown.watch === 3,
    shown
  );
  await p.screenshot({ path: '/tmp/shots/step-guidance-builder.png', fullPage: true });

  await p.fill('#g-purpose', 'Their reasons are our proof.');
  await p.selectOption('#g-part', 'Find the gap');
  await p.click('#guideBuild [data-act=gearn][data-q=q2]');
  await p.waitForTimeout(100);
  await p.fill('#gci-q3', 'Price did not come up.');
  await p.fill('#g-watch', 'Rushing\n\n  Skipping the play-back  \n');
  // Insert at the caret in line 1, then add a line and insert into it
  await p.click('#gkl-0');
  await p.evaluate(() => {
    const el = document.getElementById('gkl-0');
    el.setSelectionRange(9, 9);
    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  });
  await p.selectOption('#gIns-company', 'company_name');
  await p.waitForTimeout(100);
  await p.click('[data-act=gkladd]');
  await p.waitForTimeout(100);
  await p.keyboard.type('Because ');
  await p.selectOption('#gIns-words', 'top_pain');
  await p.waitForTimeout(100);
  const saved = await p.evaluate(() => {
    const s = B.steps.find(x => x.id === 'x_arrive');
    const lib = Services.templates.load();
    const t = lib.list.find(x => x.id === EXPERT_ID).steps.find(x => x.id === 'x_arrive');
    return {
      purpose: s.purpose,
      part: s.part,
      earns: s.earns,
      q3: s.checkIn.q3,
      q1: s.checkIn.q1,
      watch: s.watchOuts,
      first: s.keyLines[0],
      last: s.keyLines[s.keyLines.length - 1],
      n: s.keyLines.length,
      stored: t.purpose === s.purpose && t.keyLines.length === s.keyLines.length,
      selReset: document.querySelector('#gIns-words').value,
    };
  });
  check(
    'edits save to the template: purpose, part, builds, check-in, watch-outs',
    saved.purpose === 'Their reasons are our proof.' &&
      saved.part === 'Find the gap' &&
      saved.earns.join() === 'q1,q2' &&
      saved.q3 === 'Price did not come up.' &&
      /in their words/.test(saved.q1) &&
      saved.watch.join('|') === 'Rushing|Skipping the play-back' &&
      saved.stored,
    saved
  );
  check(
    'Insert puts the placeholder at the caret, and in a new line',
    saved.first === 'I hear yo{{company_name}}u. That’s smart. This is a big decision.' &&
      saved.last === 'Because {{top_pain}}' &&
      saved.n === 9 &&
      saved.selReset === '',
    saved
  );
  await p.click('[data-act=gkldel][data-i="8"]');
  await p.waitForTimeout(100);
  check(
    'a key line can be removed',
    (await p.evaluate(() => B.steps.find(x => x.id === 'x_arrive').keyLines.length)) === 8
  );
  check(
    'turning a question off again',
    await p.evaluate(() => {
      ACT.gearn({ dataset: { q: 'q2' } });
      return B.steps.find(x => x.id === 'x_arrive').earns.join() === 'q1';
    })
  );

  // the AI notes
  await p.click('#tab-admin');
  await p.waitForTimeout(300);
  check(
    'Company details says which details the AI uses',
    /Name, story, promise and proof points are also used by the AI as approved facts/.test(
      (await p.textContent('#coAiNote')) || ''
    )
  );
  await ctx.close();
}

await browser.close();
check('no page errors', errors.length === 0, errors);
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILS\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL STEP GUIDANCE CHECKS PASSED');
