// Upgrade 28: the live Next question card.
//  - sales visit (demo): the card on discovery, the must-ask for the buyer type, the reason; a homeowner line opens a
//    door and the card climbs (facts -> effect, about the person they named); "Asked it" -> "Pause", then the next
//    question after they answer; their words show as quotes; a habit chip after a closed question; quiet mode hides it
//  - the buyer type from Know your buyer changes the question (Get to the point vs Show the work), and changes mid-visit
//  - no audio (consent declined): tap the topic and what they said, and the engine still picks the next question
//  - the summary step: the recap in their words; steps without the coach show no card
//  - the full demo autoplay runs with the card on every coached step, no errors
//  - the phone's live snapshot carries the card; the console's live monitor shows it
//  - console builder: switch the coach off on a step, pick its stage; saved on the step for publishing
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
const say = (p, sp, text) =>
  p.evaluate(
    ([sp, text]) => {
      F.tx.push({ at: clock(), sp, text, si: curStep().id, step: curStep().title, o: {} });
      refresh();
    },
    [sp, text]
  );
const q = async p => (await p.textContent('#qeQ').catch(() => '')).trim();

// ---------- field app, demo, sales ----------
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(FIELD);
  await p.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('[data-act=openjob] >> nth=0');
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    F.consent = 'yes';
  });
  await p.click('[data-act=start]');
  await p.waitForTimeout(400);
  await p.evaluate(() => {
    window.playStep = () => {};
    F.tx = [];
    F.qe = null;
    renderField();
  }); // the test drives the conversation, not the demo script
  // the opening step: coach on, opening questions
  check(
    'warm-up step: the card shows an opening question',
    /Next question/.test(await p.textContent('#qeCard')) && (await q(p)).length > 10,
    await p.textContent('#qeCard').catch(() => '')
  );
  // the upfront agreement, once they have said why they called
  await say(p, 'H', 'The upstairs is miserable and the bills are crazy.');
  check(
    'warm-up: sets the upfront agreement (right company, right solution, fair price)',
    /right company, the right solution and a fair price/.test(await q(p)),
    await q(p)
  );
  await p.click('[data-act=qeasked]');
  await say(p, 'H', 'No, that sounds fair.');
  check('the agreement is recorded', await p.evaluate(() => F.qe.st.contract === 'agreed'));
  // go to discovery with the buyer read as Get to the point
  await p.evaluate(() => {
    F.data.f_bstyle = 'Get to the point';
    F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
    renderField();
  });
  await p.waitForSelector('#qeQ');
  check(
    'discovery: they said "the bills are crazy" in the opening, so it digs there first, short for a get-to-the-point buyer',
    /bill/i.test(await q(p)) && (await q(p)).split(/\s+/).length <= 12,
    await q(p)
  );
  check('discovery: says who it is for', /Get to the point/.test(await p.textContent('#qeCard .qe-h')));
  await p.click('[data-act=qeasked]');
  await p.waitForTimeout(100);
  check(
    'Asked it -> pause, no new question while they answer',
    /Pause\. Count to three\.|Let them answer\./.test(await p.textContent('#qeCard')) &&
      !(await p.locator('#qeQ').count())
  );
  await say(p, 'H', "It's an old one, but it got us through. My mom lives with us and the heat really gets to her.");
  check('after they name someone: an effect question about her', /your mom/i.test(await q(p)), await q(p));
  check(
    'their words show as a quote',
    /“[^”]*mom lives with us[^”]*”/.test(await p.textContent('#qeCard .qe-quotes').catch(() => '')),
    await p.textContent('#qeCard').catch(() => '')
  );
  // the rep asks a closed question instead: a habit chip
  await say(p, 'R', 'Did it ever have any problems?');
  check(
    'a closed question gets a quiet habit chip with a fix',
    /Closed\. Open it up/.test(await p.textContent('#qeFlag').catch(() => '')),
    await p.textContent('#qeCard')
  );
  await say(p, 'H', 'Not really.');
  check('a fresh question after their answer', (await q(p)).length > 5, await p.textContent('#qeCard'));
  // other wording
  if (await p.locator('[data-act=qealt]').count()) {
    await p.click('[data-act=qealt]');
    check('other wording: softer and deeper', (await p.locator('.qe-altbtn').count()) >= 1);
  }
  // the buyer type changes mid-visit
  const asDriver = await q(p);
  await p.evaluate(() => {
    F.data.f_bstyle = 'Show the work';
    F.qe.sug = null;
    refresh();
  });
  check(
    'buyer changed to Show the work: the card says so',
    /Show the work/.test(await p.textContent('#qeCard .qe-h')),
    await p.textContent('#qeCard .qe-h')
  );
  // quiet mode
  await p.click('#qeCard [data-act=qequiet]');
  check(
    'quiet mode hides it with one tap',
    (await p.locator('#qeQ').count()) === 0 && /Show the question coach/.test(await p.textContent('#qeCard'))
  );
  await p.click('#qeCard [data-act=qequiet]');
  check('and brings it back', (await p.locator('#qeQ, #qeWait').count()) === 1);
  // the live snapshot carries it
  const snap = await p.evaluate(() => LIVE.snapshot().qe);
  check(
    'the live snapshot carries the card for the monitor',
    snap &&
      snap.buyer === 'analytical' &&
      Array.isArray(snap.must) &&
      snap.must.length === 5 &&
      snap.quotes.some(x => /mom/.test(x)) &&
      snap.flags.closed === 1,
    snap
  );
  check('the snapshot stays small', JSON.stringify(snap).length < 1500, JSON.stringify(snap).length);
  await p.screenshot({ path: '/tmp/shots/u28-card.png' });
  // summary step: the recap in their words
  await say(p, 'H', "Honestly it is like an oven upstairs by five o'clock.");
  await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.key === 'summary');
    renderField();
  });
  check(
    'summary step: the recap in their words',
    /So(: | you mentioned ).*(Did I get that right|Is that right)\?/.test(await q(p)),
    await q(p)
  );
  await p.click('[data-act=qeasked]');
  await say(p, 'H', 'Yes, that is it.');
  check('summary step: then their #1 priority', /matters most/.test(await q(p)), await q(p));
  await p.click('[data-act=qeasked]');
  await say(p, 'H', 'My mom being okay in the heat.');
  check(
    'their #1 priority is kept in their words',
    await p.evaluate(() => F.qe.st.priority && F.qe.st.priority.text === 'My mom being okay in the heat'),
    await p.evaluate(() => F.qe.st.priority)
  );
  // presenting options: their words, their priority, the agreement
  await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.key === 'options');
    renderField();
  });
  check(
    'options step: checks the option against their #1 priority, in their words',
    /"My mom being okay in the heat"/.test(await q(p)),
    await q(p)
  );
  const brief = await p.textContent('#qeBrief').catch(() => '');
  check(
    'options step: "Present with their words" shows the priority, the pains and the agreement',
    /Present with their words/.test(brief) &&
      /#1 priority\s*“My mom being okay in the heat”/.test(brief) &&
      /oven/.test(brief) &&
      /Upfront agreement:\s*Agreed/.test(brief),
    brief
  );
  await p.click('[data-act=qeasked]');
  await say(p, 'H', 'That would make a big difference for her.');
  check(
    'options step: the next check-in uses another pain in their words',
    /"[^"]+"/.test(await q(p)) && !/My mom being okay/.test(await q(p)),
    await q(p)
  );
  await p.screenshot({ path: '/tmp/shots/u28-present.png' });
  // the close: back to the upfront agreement, one part at a time
  await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.key === 'salesclose');
    renderField();
  });
  check(
    'close: back to the agreement, the right company first',
    /right company to take care of this/.test(await q(p)) &&
      /Back to what you agreed up front: right company/.test(await p.textContent('#qeCard')),
    await p.textContent('#qeCard')
  );
  await p.click('[data-act=qeasked]');
  await say(p, 'H', 'Yes, I think so.');
  check(
    'close: then the right solution, with their #1 priority',
    /Does this solution take care of "My mom being okay in the heat"\?/.test(await q(p)),
    await q(p)
  );
  await p.click('[data-act=qeasked]');
  await say(p, 'H', 'It does.');
  check('close: then a fair price', /Does the investment feel fair for what it solves\?/.test(await q(p)), await q(p));
  // a step without the coach shows no card
  await p.evaluate(() => {
    const s = visibleSteps().find(x => x.key === 'audit');
    s.qe = { on: false };
    F.idx = visibleSteps().indexOf(s);
    renderField();
  });
  check('a step with the coach off shows no card', (await p.locator('#qeCard').count()) === 0);
  check('sales demo: no page errors', errors.length === 0, errors);
  await ctx.close();
}

// ---------- no audio: tap what they said ----------
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(FIELD);
  await p.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('[data-act=openjob] >> nth=0');
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    F.consent = 'no';
  });
  await p.click('[data-act=start]');
  await p.waitForTimeout(400);
  await p.evaluate(() => {
    F.idx = visibleSteps().findIndex(s => s.key === 'discovery');
    renderField();
  });
  check('no audio: tap chips show', /No audio: tap what they said/.test(await p.textContent('#qeCard')));
  const first = await q(p);
  await p.click('[data-act=qeasked]');
  await p.click('#qeCard [data-act=qetopic][data-k=comfort]');
  await p.click('#qeCard [data-act=qetap][data-k=surface]');
  const dig = await q(p);
  check(
    'tapped "Fine / short" -> the engine digs',
    dig && dig !== first && /wish it wasn|worked on|great|repairs|How long/i.test(dig),
    [first, dig]
  );
  await p.click('[data-act=qeasked]');
  await p.click('#qeCard [data-act=qetap][data-k=vivid_word]');
  check(
    'tapped "Strong words" -> it climbs, and nothing is quoted from a tap',
    (await q(p)).length > 5 && (await p.locator('#qeCard .qe-quotes').count()) === 0,
    await p.textContent('#qeCard')
  );
  check('no audio: no page errors', errors.length === 0, errors);
  await ctx.close();
}

// ---------- the full demo autoplay, technician and sales ----------
for (const role of ['tech', 'sales']) {
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(FIELD);
  await p.evaluate(r => localStorage.setItem('whcoach_role', JSON.stringify(r)), role);
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('[data-act=openjob] >> nth=0');
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    F.consent = 'yes';
  });
  await p.click('[data-act=start]');
  await p.waitForTimeout(300);
  // speed the demo up: every coached step renders the card from the demo lines
  const seen = await p.evaluate(async () => {
    const shown = [];
    for (let i = 0; i < visibleSteps().length; i++) {
      F.idx = i;
      const s = curStep();
      demoFill(s);
      for (const l of (window.TX && TX[s.key]) || []) F.tx.push({ at: clock(), sp: l[0], text: l[1], si: s.id, o: {} });
      renderField();
      if (document.querySelector('#qeCard')) shown.push(s.key);
    }
    return shown;
  });
  check(
    `${role} demo: the card shows on the coached steps`,
    role === 'tech'
      ? ['arrive', 'review', 'present', 'close'].every(k => seen.includes(k)) || seen.length >= 3
      : ['warmup', 'discovery', 'summary', 'options', 'salesclose'].every(k => seen.includes(k)),
    seen
  );
  check(`${role} demo: no page errors`, errors.length === 0, errors);
  await ctx.close();
}

// ---------- console: builder and live monitor ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    V.view = 'builder';
    const t = LIB.list.find(x => x.track === 'sales');
    B = t;
    LIB.editing = t.id;
    V.sel = t.steps.find(s => s.key === 'discovery').id;
    renderBuilder();
  });
  await p.waitForSelector('#qeBuild');
  check(
    'builder: the Question coach card on the step',
    /Question coach/.test(await p.textContent('#qeBuild')) &&
      /Discovery: must-asks and ladders/.test(await p.textContent('#qeBuild'))
  );
  await p.click('#qeBuild [data-act=qebstage][data-k=outcome]');
  check(
    'builder: pick the stage, saved on the step',
    await p.evaluate(() => {
      const s = B.steps.find(x => x.key === 'discovery');
      return s.qe && s.qe.on === true && s.qe.stage === 'outcome';
    })
  );
  await p.click('#qeBuild [data-act=qebon]');
  check(
    'builder: switch it off, saved on the step',
    (await p.evaluate(() => B.steps.find(x => x.key === 'discovery').qe.on === false)) &&
      /Off on this step/.test(await p.textContent('#qeBuild'))
  );
  // the live monitor shows a phone's card from its snapshot
  await p.evaluate(() => {
    REMOTE['t9'] = {
      seen: Date.now(),
      s: {
        v: 1,
        tech: 'Jordan P.',
        job: { home: 'Job 12' },
        screen: 'step',
        t0: Date.now() - 600000,
        idx: 2,
        of: 9,
        stepLabel: 'Deep discovery',
        steps: [],
        tx: [],
        coach: [],
        miss: [],
        qe: {
          q: 'How does that affect your mom?',
          rung: 'effect',
          why: 'They named someone',
          wait: false,
          buyer: 'driver',
          quiet: false,
          must: [
            { k: 'system', asked: true, rung: 'effect' },
            { k: 'comfort', asked: false },
          ],
          flag: null,
          flags: { closed: 2, trailing_or: 1 },
          quotes: ['my mom lives with us'],
          priority: 'my mom',
          contract: 'agreed',
        },
      },
    };
    V.view = 'monitor';
    V.mon = 'r:t9';
    renderMonitor();
  });
  await p.waitForSelector('#qeMon', { timeout: 5000 }).catch(() => {});
  const mon = await p.textContent('#qeMon').catch(() => '');
  check(
    "monitor: the phone's current question, buyer, dots, quotes and habits",
    /#1 priority: “my mom”/.test(mon) &&
      /Upfront agreement: agreed/.test(mon) &&
      /How does that affect your mom\?/.test(mon) &&
      /Get to the point/.test(mon) &&
      /System · Effect/.test(mon) &&
      /my mom lives with us/.test(mon) &&
      /Closed ×2/.test(mon),
    mon
  );
  await p
    .locator('#qeMon')
    .screenshot({ path: '/tmp/shots/u28-monitor.png' })
    .catch(() => {});
  check('console: no page errors', errors.length === 0, errors);
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL PASS');
