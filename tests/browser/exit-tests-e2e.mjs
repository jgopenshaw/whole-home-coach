// Expert in the Room, PR 5: finish lines (exit tests) with an override reason.
//  - the rules: on for the Expert template's steps (also copies saved before the setting), off elsewhere, off with
//    no text; what is still open; send-back answers; reasons
//  - field: the finish line under the goal; Next before it is reached opens "Before you move on" (nothing moves);
//    "Finish this step" closes it; "Move on anyway" needs a reason ("Something else" needs words) and saves it with the
//    visit; reached steps pass straight through and are noted; step 9: a no shows "Go back to …", which goes back,
//    clears the answer and notes it; "Stay here" hides it; text is escaped; steps without a finish line are unchanged
//  - console: the builder's Finish line card (off on other templates, turn on, text, the items checked, a pick's
//    answer, where another answer sends the rep); the visit review's Finish lines section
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

  const rules = await p.evaluate(() => {
    const x = expertSeed().steps.find(s => s.id === 'x_arrive');
    const copy = JSON.parse(JSON.stringify(x));
    delete copy.exit.on;
    return {
      expert: expertSeed().steps.every(s => EXIT.isOn(s)),
      oldCopy: EXIT.isOn(copy),
      off: EXIT.isOn(Object.assign({}, x, { exit: Object.assign({}, x.exit, { on: false }) })),
      noText: EXIT.isOn(Object.assign({}, x, { exit: Object.assign({}, x.exit, { text: ' ' }) })),
      other: EXIT.isOn({ id: 's_brief', exit: { text: 'Something' } }),
      sales: seedFor('sales').steps.some(s => EXIT.isOn(s)),
      open: EXIT.open(x, { e_reason1: 'A' }).map(o => o.label),
      openBlank: EXIT.open(x, { e_reason1: 'A', e_reason2: '   ' }).length,
      okOther: [
        EXIT.reasonOk('other', ''),
        EXIT.reasonOk('other', 'x'),
        EXIT.reasonOk('ahead', ''),
        EXIT.reasonOk('nope', 'x'),
      ],
    };
  });
  check(
    'on for every Expert step and for copies saved before the setting; off when turned off, with no text, or elsewhere',
    rules.expert && rules.oldCopy && !rules.off && !rules.noText && !rules.other && !rules.sales,
    rules
  );
  check(
    'what is still open, blanks included; “Something else” needs words',
    rules.open.join() === 'Reason 2, in their words' &&
      rules.openBlank === 1 &&
      rules.okOther.join() === 'false,true,true,false',
    rules
  );

  // the built-in sales template has no finish lines: Next just moves on
  const plain = await p.evaluate(() => {
    const before = F.idx;
    const fl = !!document.querySelector('.finishline');
    ACT.next();
    return { fl, moved: F.idx === before + 1, gate: !!document.querySelector('.gate') };
  });
  check('steps without a finish line are unchanged', !plain.fl && plain.moved && !plain.gate, plain);

  // Expert step 2, nothing captured
  const g1 = await p.evaluate(() => {
    P = expertSeed();
    F.data = {};
    F.exits = {};
    F.gate = null;
    F.idx = visibleSteps().findIndex(s => s.id === 'x_arrive');
    renderField();
    const fl = document.querySelector('.finishline');
    return { text: fl.innerText, met: fl.classList.contains('met') };
  });
  check(
    'the finish line shows under the goal',
    /Finish line: At least two reasons captured in their words/.test(g1.text) && !g1.met,
    g1
  );
  await p.click('[data-act=next]');
  await p.waitForTimeout(150);
  const g2 = await p.evaluate(() => ({
    idx: curStep().id,
    title: document.querySelector('.gate h2').textContent,
    open: [...document.querySelectorAll('.gate-item')].map(e => e.textContent),
    hFinish: document.querySelector('[data-act=gatefinish]').getBoundingClientRect().height,
    hMove: document.querySelector('[data-act=gatemove]').getBoundingClientRect().height,
  }));
  check(
    'Next before the finish line asks first, and nothing moves',
    g2.idx === 'x_arrive' &&
      g2.title === 'Before you move on' &&
      g2.open.join('|') === 'Reason 1, in their words|Reason 2, in their words' &&
      g2.hFinish >= 52 &&
      g2.hMove >= 52,
    g2
  );
  await p.screenshot({ path: '/tmp/shots/exit-gate.png' });
  await p.click('[data-act=gatefinish]');
  await p.waitForTimeout(150);
  check(
    '“Finish this step” closes the sheet and stays on the step',
    await p.evaluate(() => !document.querySelector('.gate') && curStep().id === 'x_arrive' && !F.gate)
  );

  // move on anyway
  await p.click('[data-act=next]');
  await p.click('[data-act=gatemove]');
  await p.waitForTimeout(100);
  const r1 = await p.evaluate(() => ({
    title: document.querySelector('.gate h2').textContent,
    reasons: [...document.querySelectorAll('[data-act=gatereason]')].map(b => b.textContent),
    disabled: document.querySelector('[data-act=gatego]').disabled,
  }));
  check(
    '“Move on anyway” asks why, and Move on waits for a reason',
    r1.title === 'Why are you moving on?' &&
      r1.reasons.join('|') ===
        'The homeowner moved us ahead|We covered it earlier|It doesn’t apply in this home|Something else' &&
      r1.disabled,
    r1
  );
  await p.click('[data-act=gatereason][data-r=other]');
  await p.waitForTimeout(100);
  const otherOff = await p.evaluate(() => document.querySelector('[data-act=gatego]').disabled);
  await p.fill('#gateNote', 'They wanted <b>the attic</b> first');
  const otherOn = await p.evaluate(() => !document.querySelector('[data-act=gatego]').disabled);
  check('“Something else” needs a few words before Move on works', otherOff && otherOn, { otherOff, otherOn });
  await p.click('[data-act=gatereason][data-r=ahead]');
  await p.waitForTimeout(100);
  check(
    'the words typed are kept when another reason is picked',
    (await p.inputValue('#gateNote')) === 'They wanted <b>the attic</b> first'
  );
  await p.screenshot({ path: '/tmp/shots/exit-reason.png' });
  await p.click('[data-act=gatego]');
  await p.waitForTimeout(150);
  const r2 = await p.evaluate(() => ({
    now: curStep().id,
    rec: F.exits.x_arrive,
    gate: !!document.querySelector('.gate'),
    saved: (JSON.parse(localStorage.getItem('whcoach_visit_in_progress_v1') || '{}').exits || {}).x_arrive,
    sent: (VS.fieldData().exits || {}).x_arrive,
  }));
  check(
    'moving on saves the reason with the visit and goes to the next step',
    r2.now === 'x_intro' &&
      !r2.gate &&
      r2.rec.met === false &&
      r2.rec.reason === 'ahead' &&
      r2.rec.reasonLabel === 'The homeowner moved us ahead' &&
      r2.rec.note === 'They wanted <b>the attic</b> first' &&
      r2.rec.open.join('|') === 'Reason 1, in their words|Reason 2, in their words' &&
      r2.rec.n === 2 &&
      r2.rec.title === 'Arrive and connect' &&
      !!r2.saved &&
      !!r2.sent,
    r2
  );

  // a reached finish line passes straight through and is noted
  const r3 = await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.id === 'x_arrive');
    F.data.e_reason1 = 'Recommended';
    F.data.e_reason2 = 'Own employees';
    renderField();
    const met = document.querySelector('.finishline').classList.contains('met');
    ACT.next();
    return { met, now: curStep().id, rec: F.exits.x_arrive, gate: !!document.querySelector('.gate') };
  });
  check(
    'a reached finish line shows a check, passes straight through, and is noted as reached',
    r3.met && r3.now === 'x_intro' && !r3.gate && r3.rec.met === true && !r3.rec.reason,
    r3
  );

  // step 9: a no sends the rep back
  const s1 = await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.id === 'x_checkin');
    F.data.e_reason3 = '<i>On time</i>';
    F.data.e_yes_company = 'No: go back to Earn trust';
    renderField();
    const c = document.querySelector('.sendback');
    return c
      ? {
          head: c.querySelector('b').textContent,
          go: c.querySelector('[data-act=sendback]').textContent,
          words: c.querySelector('.sb-words').textContent,
          italic: !!c.querySelector('i'),
          h: c.querySelector('[data-act=sendback]').getBoundingClientRect().height,
        }
      : null;
  });
  check(
    'step 9: a no on the company shows one tap back to the Introduction, with their reasons, escaped',
    !!s1 &&
      s1.head === 'Not yet: Are we the right company?' &&
      s1.go === 'Go back to Introduction' &&
      /Recommended · Own employees · <i>On time<\/i>/.test(s1.words) &&
      !s1.italic &&
      s1.h >= 52,
    s1
  );
  await p.screenshot({ path: '/tmp/shots/exit-sendback.png' });
  await p.click('[data-act=sbstay]');
  await p.waitForTimeout(100);
  check('“Stay here” hides the card', !(await p.locator('.sendback').count()));
  const s2 = await p.evaluate(() => {
    F.sbStay = null;
    renderField();
    ACT.sendback({ dataset: { to: 'x_intro' } });
    return { now: curStep().id, answer: F.data.e_yes_company, rec: F.exits.x_checkin };
  });
  check(
    '“Go back” goes back, clears the answer so it is asked again, and notes it',
    s2.now === 'x_intro' &&
      s2.answer === undefined &&
      s2.rec.sentBack.length === 1 &&
      s2.rec.sentBack[0].to === 'Introduction' &&
      s2.rec.sentBack[0].answer === 'No: go back to Earn trust',
    s2
  );
  const s3 = await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.id === 'x_checkin');
    F.data.e_yes_company = 'Yes';
    F.data.e_yes_solution = 'Yes';
    renderField();
    const card = !!document.querySelector('.sendback');
    ACT.next();
    return { card, rec: F.exits.x_checkin };
  });
  check(
    'a yes the second time: no card, reached, and the send-back is still on record',
    !s3.card && s3.rec.met === true && s3.rec.sentBack.length === 1,
    s3
  );

  // escaping
  const esc1 = await p.evaluate(() => {
    const s = P.steps.find(x => x.id === 'x_intro');
    s.exit.text = '<img src=x onerror="window.__x=1"> done';
    F.idx = visibleSteps().indexOf(s);
    renderField();
    return { img: !!document.querySelector('.finishline img'), text: document.querySelector('.finishline').innerText };
  });
  check(
    'finish line text is escaped',
    !esc1.img && /<img src=x/.test(esc1.text) && !(await p.evaluate(() => window.__x)),
    esc1
  );
  await ctx.close();
}

/* ---------- 2. console ---------- */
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
  const off = await p.evaluate(() => ({
    btn: (document.querySelector('#exitBuild [data-act=xon]') || {}).textContent,
    text: !!document.querySelector('#x-text'),
  }));
  check('another template’s step: the finish line is off, with one button', off.btn === 'Off' && !off.text, off);
  await p.click('#exitBuild [data-act=xon]');
  await p.waitForTimeout(150);
  await p.fill('#x-text', 'Every check is done.');
  const firstTask = await p.evaluate(() => {
    const s = bStep(V.sel);
    return (s.fields.find(f => f.type === 'task' || f.type === 'check') || s.fields[0]).id;
  });
  await p.check(`#xf-${firstTask}`);
  await p.waitForTimeout(150);
  const on = await p.evaluate(id => {
    const s = bStep(V.sel);
    return { exit: s.exit, isOn: EXIT.isOn(s), id, type: s.fields.find(f => f.id === id).type };
  }, firstTask);
  check(
    'turned on: the text and the items checked save to the step, and it counts as on',
    on.isOn &&
      on.exit.on === true &&
      on.exit.text === 'Every check is done.' &&
      (on.type === 'task' ? on.exit.done : on.exit.filled).includes(firstTask),
    on
  );

  await p.evaluate(() => {
    ACT.tedit({ dataset: { id: EXPERT_ID } });
    ACT.sel({ dataset: { sid: 'x_checkin' } });
  });
  await p.waitForTimeout(200);
  const nine = await p.evaluate(() => ({
    btn: document.querySelector('#exitBuild [data-act=xon]').textContent,
    text: document.querySelector('#x-text').value,
    eq: document.querySelector('#xeq-e_yes_company').value,
    sb: [...document.querySelectorAll('#exitBuild [data-xsb]')].map(s => s.dataset.xsb + '=' + s.value),
  }));
  check(
    'step 9 in the builder: on, its answers, and where a no sends the rep',
    nine.btn === 'On' &&
      /Two spoken yeses/.test(nine.text) &&
      nine.eq === 'Yes' &&
      nine.sb.join() === 'e_yes_company=x_intro,e_yes_solution=x_findings',
    nine
  );
  await p.screenshot({ path: '/tmp/shots/exit-builder.png', fullPage: true });
  await p.selectOption('[data-xsb=e_yes_company]', 'x_arrive');
  await p.waitForTimeout(100);
  await p.selectOption('#xeq-e_yes_solution', '');
  await p.waitForTimeout(100);
  const ed = await p.evaluate(() => B.steps.find(s => s.id === 'x_checkin').exit);
  check(
    'changing where a no goes, and “any answer”, save to the step',
    ed.sendBack.e_yes_company['No: go back to Earn trust'] === 'x_arrive' &&
      !('e_yes_solution' in ed.equals) &&
      ed.filled.includes('e_yes_solution') &&
      !ed.sendBack.e_yes_solution,
    ed
  );
  await p.uncheck('#xf-e_yes_company');
  await p.waitForTimeout(100);
  check(
    'unchecking an item takes it out of the finish line',
    await p.evaluate(() => {
      const e = B.steps.find(s => s.id === 'x_checkin').exit;
      return !('e_yes_company' in e.equals) && !e.filled.includes('e_yes_company') && !e.sendBack.e_yes_company;
    })
  );
  await p.click('#exitBuild [data-act=xon]');
  await p.waitForTimeout(100);
  check(
    'turning it off keeps the settings but stops it',
    await p.evaluate(() => {
      const s = B.steps.find(x => x.id === 'x_checkin');
      return s.exit.on === false && !EXIT.isOn(s) && /Two spoken yeses/.test(s.exit.text);
    })
  );

  // a library made before finish lines is told what the newer built-in version brings
  const newer = await p.evaluate(() => {
    B.rev = 1;
    renderBuilder();
    return (document.getElementById('builtinNewer') || {}).textContent || '';
  });
  check(
    'an older copy of the built-in template says what is new',
    /finish lines on every step, and where a no at step 9 sends the rep/.test(newer),
    newer
  );

  // the visit review
  const rv = await p.evaluate(() => {
    const exits = {
      x_arrive: {
        n: 2,
        title: 'Arrive and connect',
        text: 'At least two reasons captured in their words.',
        met: false,
        open: ['Reason 2, in their words'],
        reason: 'ahead',
        reasonLabel: 'The homeowner moved us ahead',
        note: '<script>x</script> attic first',
      },
      x_prepare: { n: 1, title: 'Prepare', text: 'Loaded.', met: true, open: [] },
      x_checkin: {
        n: 9,
        title: 'Check in before price',
        text: 'Two spoken yeses.',
        met: true,
        open: [],
        sentBack: [{ to: 'Introduction', answer: 'No: go back to Earn trust' }],
      },
    };
    const host = document.createElement('div');
    host.innerHTML = finishLinesHTML({ field_data: { exits } });
    document.body.appendChild(host);
    const card = host.querySelector('#finishLines');
    return {
      none: finishLinesHTML({ field_data: {} }) === '' && finishLinesHTML({}) === '',
      summary: card.querySelector('.rec-top .muted').textContent,
      rows: [...card.querySelectorAll('.fl-row')].map(r => r.querySelector('.fl-tag').textContent),
      moved: card.querySelector('.fl-row.moved').innerText,
      script: !!card.querySelector('script'),
      met: [...card.querySelectorAll('.fl-met span')].map(s => s.textContent),
    };
  });
  check(
    'visit review: a summary line, moved-on and sent-back steps with the reason, reached steps as checks',
    rv.none &&
      rv.summary === '2 of 3 reached · moved on at 1' &&
      rv.rows.join('|') === 'Moved on anyway|Sent back once' &&
      /Reason: The homeowner moved us ahead · “<script>x<\/script> attic first”/.test(rv.moved) &&
      /Still open: Reason 2, in their words/.test(rv.moved) &&
      !rv.script &&
      rv.met.join() === '01 ✓',
    rv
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
console.log('ALL FINISH LINE CHECKS PASSED');
