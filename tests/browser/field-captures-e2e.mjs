// The Expert in the Room, 0.44.0: the homeowner's words, kept with one tap (js/captures.js).
//  - field: reasons, pains with a ladder each, #1, rooms, people, what they want, paired priorities, lead source;
//    nothing is saved before Keep; Discovery ticks its own checklist; the mirroring tip; the partner question;
//    typed in with no audio; restored after a reload; other templates as before
//  - console: "What they told us" on the visit page, and the short list on older visits; the builder
//  SHOTS=<folder> also saves the screenshots used in the pull request.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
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
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g|supabase\.co\/realtime/, r => r.abort());
let record;

/* ---------- 1. field ---------- */
for (const [device, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['ipad', { width: 820, height: 1180 }],
]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${device}: ${e}`));
  await block(p);
  await p.goto(FIELD);
  await p.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('[data-act=openjob] >> nth=0');
  await p.waitForTimeout(400);
  await p.click('[data-act=start]');
  await p.waitForTimeout(400);
  check(`${device}: another template has no capture cards`, !(await p.locator('.cap').count()));

  /** Open a step of the Expert template. keep: go on with the same visit. */
  const open = (id, keep) =>
    p.evaluate(
      ([id, keep]) => {
        playStep = () => {}; // no demo conversation: the test says every line
        F.timers.forEach(clearTimeout);
        P = expertSeed();
        if (!keep) Object.assign(F, { data: {}, tx: [], qe: null, cap: null, afHeard: {}, afTyped: {}, afSugg: {} });
        F.consent = 'yes';
        F.idx = visibleSteps().findIndex(s => s.id === id);
        renderField();
      },
      [id, !!keep]
    );
  /** A line of the conversation, through the same steps as the microphone. */
  const say = (sp, text) =>
    p.evaluate(
      ([sp, text]) => {
        F.tx.push({ sp, text, at: clock() });
        AutoFill.line(text);
        refresh();
      },
      [sp, text]
    );
  const tap = sel => p.evaluate(sel => document.querySelector(sel).click(), sel);
  const data = () => p.evaluate(() => JSON.parse(JSON.stringify(F.data)));
  const text = sel => p.evaluate(sel => (document.querySelector(sel) || {}).innerText || '', sel);
  const shot = async (name, from, to) => {
    if (!SHOTS) return;
    await p.setViewportSize({ width: viewport.width, height: 5200 });
    await p.evaluate(() => (document.querySelector('.ph-body').scrollTop = 0));
    const clip = await p.evaluate(
      ([from, to]) => {
        const a = document.querySelector(from).getBoundingClientRect(),
          b = document.querySelector(to || from).getBoundingClientRect();
        return { x: 0, y: a.y - 14, width: innerWidth, height: b.bottom - a.y + 28 };
      },
      [from, to]
    );
    await p.screenshot({ path: `${SHOTS}/${device}-${name}.png`, clip });
    await p.setViewportSize(viewport);
  };

  // step 2: reasons
  await open('x_arrive');
  await say('R', 'Out of all the companies out there, what made you invite us out?');
  await say('H', 'Well, our neighbor recommended you and your techs are your own employees.');
  let d = await data();
  check(
    `${device}: a reason is suggested word for word, and nothing is saved before Keep`,
    !d.e_reason1 && /Our neighbor recommended you”/.test(await text('.cap-heard')) && !d.e_liked,
    [d, await text('.cap-heard')]
  );
  await tap('[data-act=capkeep]');
  await tap('[data-act=capkeep]');
  await say('H', 'We are getting a couple of other quotes.');
  d = await data();
  check(
    `${device}: two reasons from one answer, in order; the finish line is reached`,
    d.e_reason1 === 'Our neighbor recommended you' &&
      d.e_reason2 === 'Your techs are your own employees' &&
      /2 of 3/.test(await text('#capReasons')) &&
      (await p.locator('.finishline.met').count()) === 1,
    d
  );
  check(
    `${device}: “other quotes” is other bids, never what they liked about us`,
    d.e_bids === 'Getting other bids' && !d.e_liked && !(await p.locator('.cap-heard').count()),
    d
  );
  await say('R', 'And what else?');
  await say('H', 'You actually answered the phone.');
  await shot('reasons', '.finishline', '#capReasons');
  await tap('[data-act=capdrop]');
  await say('H', 'You actually answered the phone.');
  check(`${device}: “Not this” is not offered again`, !(await p.locator('.cap-heard').count()));
  await p.fill('#fv-e_reason3', 'You <b>answered</b>');
  await p.evaluate(() => refresh());
  check(
    `${device}: the text box stays while they type`,
    (await p.inputValue('#fv-e_reason3')) === 'You <b>answered</b>'
  );
  await p.press('#fv-e_reason3', 'Enter');
  const line = await text('.keylines');
  check(
    `${device}: the key line plays all three back, in the middle of the sentence, as text`,
    line.includes('because our neighbor recommended you, your techs are your own employees and you <b>answered</b>.') &&
      !(await p.locator('.cap b').count()),
    line
  );
  await tap('[data-act=capedit][data-id=e_reason1]');
  await p.fill('#fv-e_reason1', '');
  await tap('[data-act=capdone]');
  d = await data();
  check(
    `${device}: an emptied reason moves the others up`,
    d.e_reason1 === 'Your techs are your own employees' && d.e_reason2 === 'You <b>answered</b>' && !('e_reason3' in d),
    d
  );
  await p.evaluate(() => {
    F.data.e_reason2 = 'Our neighbor recommended you';
  });

  // step 5: pains
  await open('x_discovery', true);
  check(
    `${device}: the must-asks still open are listed`,
    await p.evaluate(() => {
      for (const id of ['x5.01', 'x5.03', 'x5.04', 'x5.05']) F.qe.st.asked.push(id);
      F.qe.sug = null;
      refresh();
      return /Still to ask: System, Comfort, Dust, Bills, Household/.test(
        document.querySelector('#qeLeft').textContent
      );
    })
  );
  check(`${device}: a finished part ticks its own item`, (await data()).e_situation === 'done');
  await tap('[data-act=task][data-fid=e_situation]');
  await p.evaluate(() => refresh());
  check(`${device}: an unticked item stays unticked`, (await data()).e_situation !== 'done');
  await say('R', 'Where in the home is it uncomfortable?');
  await say('H', "It's fine, no complaints.");
  check(`${device}: a surface answer is not a pain`, !(await p.locator('.cap-heard').count()));
  await say('H', 'The upstairs bedroom is like an oven.');
  check(
    `${device}: what they said, and a mirroring tip`,
    /They said: “The upstairs bedroom is like an oven”/.test(await text('#qeSaid')) &&
      /Or just mirror: “Like an oven\?” Then wait\./.test(await text('#qeMirror')),
    [await text('#qeSaid'), await text('#qeMirror')]
  );
  await tap('[data-act=capkeep][data-k=pain]');
  d = await data();
  check(
    `${device}: the #1 pain also gives the quote and where to start`,
    d.e_top_pain === 'The upstairs bedroom is like an oven' &&
      d.e_quote === d.e_top_pain &&
      d.e_room === 'The upstairs bedroom',
    d
  );
  await say('R', 'How long has that been going on?');
  await say('H', 'My daughter sleeps on the couch all summer.');
  check(
    `${device}: an answer on the ladder is not a second pain; the ladder moves on`,
    !(await p.locator('.cap-heard').count()) &&
      /Facts ✓/.test(await text('.cap-pain.top .cap-ladder')) &&
      /Next: ask how that affects them/.test(await text('.cap-pain.top')) &&
      /Their daughter/.test(await text('.cap-pain.top .cap-tags')),
    await text('#capPains')
  );
  await say('R', 'How does that affect your daughter?');
  await say('H', 'She has asthma, so it is awful for her.');
  check(
    `${device}: no mirroring on health, and no question plays it back`,
    !(await p.locator('#qeMirror').count()) &&
      /asthma/.test(await text('#qeSaid')) &&
      !/asthma/.test(await text('#qeQ')),
    [await text('#qeSaid'), await text('#qeQ')]
  );
  await say('R', 'How do you feel about your summer power bills?');
  await say('H', 'Our power bill was $480 in July.');
  await tap('[data-act=capkeep][data-k=pain]');
  await say('R', 'How much dust do you notice building up between cleanings?');
  await say('H', 'There is dust everywhere a day after I clean the kitchen.');
  await shot('question', '#qeCard');
  await shot('pains', '#capPains');
  if (device === 'ipad') await shot('discovery', '.finishline', '#capOutcome');
  await tap('[data-act=capkeep][data-k=pain]');
  await say('R', 'If nothing changes, what does next summer look like?');
  await say('H', 'Even more dust, I guess.');
  check(
    `${device}: another pain at Future does not tick the ladder`,
    (await data()).e_ladder !== 'done' && /Future ✓/.test(await text('#capPains')),
    await text('#capPains')
  );
  await tap('[data-act=captop][data-id=e_pain3]');
  d = await data();
  check(
    `${device}: Make it #1 swaps the words, moves the ladder with them, and the ladder part is then done`,
    /^There is dust everywhere/.test(d.e_top_pain) &&
      d.e_pain3 === 'The upstairs bedroom is like an oven' &&
      d.e_ladder === 'done' &&
      /There is dust/.test(await text('.cap-pain.top')) &&
      d.e_room === 'The kitchen',
    d
  );
  await tap('[data-act=captop][data-id=e_pain3]');
  check(`${device}: and back again, the tick goes away by itself`, (await data()).e_ladder !== 'done', await data());

  // rooms, people, what they want
  await tap('[data-act=capperson][data-n="Their daughter"]');
  await tap('[data-act=caproom][data-n="The upstairs bedroom"]');
  if ((await data()).e_room !== 'The upstairs bedroom') await tap('[data-act=caproom][data-n="The upstairs bedroom"]');
  await tap('[data-act=capadd][data-k=room]');
  await p.fill('#capAdd', 'Den');
  await tap('[data-act=capaddok]');
  await tap('[data-act=capadd][data-k=person]');
  await p.fill('#capAdd', 'my husband');
  await p.press('#capAdd', 'Enter');
  d = await data();
  check(
    `${device}: rooms and people: tapped or added; the start room stays`,
    d.e_room === 'The upstairs bedroom' &&
      d.e_person === 'Their daughter and their husband' &&
      /Den/.test(await text('#capWhere')) &&
      /Upstairs bedroom · start here/.test(await text('#capWhere')),
    [d, await text('#capWhere')]
  );
  check(
    `${device}: the key line speaks to them`,
    /How does that affect your daughter and your husband\?/.test(await text('.keylines')),
    await text('.keylines')
  );
  await say('R', 'If we got this right, what would be different for you?');
  await say('H', 'Everyone sleeps upstairs again, and the bills stop climbing.');
  check(`${device}: what they want waits for Keep`, !(await data()).e_outcome);
  await tap('[data-act=capkeep][data-k=outcome]');
  check(
    `${device}: what they want, kept`,
    (await data()).e_outcome === 'Everyone sleeps upstairs again, and the bills stop climbing'
  );
  await shot('where', '#capWhere', '#capOutcome');
  const small = await p.evaluate(() =>
    [...document.querySelectorAll('.cap button, .cap input, .qe-card button')]
      .filter(b => b.getBoundingClientRect().height < 52)
      .map(b => b.innerText || b.id)
  );
  check(`${device}: every button is at least 52 px tall`, !small.length, small);
  check(
    `${device}: nothing runs off the side`,
    await p.evaluate(() =>
      [...document.querySelectorAll('.cap *')].every(e => e.getBoundingClientRect().right <= innerWidth)
    )
  );

  // a reload keeps it all
  await p.evaluate(() => {
    persistVisit();
    F = freshVisit();
    restoreVisit();
    renderField();
  });
  check(
    `${device}: a restored visit keeps the pains and their ladder`,
    /#1 pain/.test(await text('#capPains')) && /Effect ✓/.test(await text('.cap-pain.top')),
    await text('#capPains')
  );
  await open('x_assessment', true);
  check(
    `${device}: step 6 starts in that room`,
    /Let’s start in the upstairs bedroom, since/.test(await text('.keylines')),
    await text('.keylines')
  );

  // step 8: priorities
  await open('x_options', true);
  await say('R', 'Which matters more to you: quiet operation or smaller temperature swings?');
  await say('H', 'Oh, quiet for sure.');
  check(`${device}: the pair stays until the rep taps`, (await p.locator('.qe-pair .btn').count()) === 2);
  await tap('.qe-pair [data-i="0"]');
  await shot('priorities', '#qeCard', '#capPrio');
  await tap('[data-act=qepair][data-i=both]');
  await tap('[data-act=qepass]');
  d = await data();
  check(
    `${device}: one tap, both, and skip; the first is used in the key line`,
    d.e_priorities === 'Quiet operation, Fresher air, Getting rid of hot and cold spots' &&
      !(await p.locator('.qe-pair').count()) &&
      /what you said about quiet operation\?/.test(await text('.keylines')),
    [d.e_priorities, await text('.keylines')]
  );
  await tap('[data-act=capprdel][data-i="1"]');
  check(
    `${device}: Remove`,
    (await data()).e_priorities === 'Quiet operation, Getting rid of hot and cold spots',
    await data()
  );

  // steps 1 and 9: lead source
  await open('x_checkin', true);
  const partnerLine = /How comfortable are you with/;
  check(
    `${device}: with no lead source the partner line is hidden, and not promised`,
    !partnerLine.test(await text('.keylines')) && !/lead source/.test(await text('.keylines')),
    await text('.keylines')
  );
  await open('x_prepare', true);
  await tap('#leadSource [data-o="Referral"]');
  await shot('lead', '#leadSource');
  await open('x_checkin', true);
  check(`${device}: another lead source: still hidden`, !partnerLine.test(await text('.keylines')));
  await open('x_prepare', true);
  await tap('#leadSource [data-o="Retail partner"]');
  await open('x_checkin', true);
  await tap('[data-act=qeasked]');
  await say('H', 'Really good so far.');
  check(
    `${device}: a partner lead gets the question and the key line`,
    /How comfortable are you with Retail partner\?/.test(await text('.keylines')) &&
      (await text('#qeQ')) === 'How comfortable are you with Retail partner?',
    [await text('.keylines'), await text('#qeQ')]
  );
  await shot('partner', '#qeCard', '.keylines');
  await p.evaluate(() => {
    localStorage.setItem('whcoach_company_profile_demo', JSON.stringify({ lead_sources: [] }));
  });
  await open('x_prepare', true);
  check(
    `${device}: no lead sources yet: the “Fill this in” marker`,
    /Fill this in: lead source/.test(await text('#leadSource'))
  );
  await p.evaluate(() => localStorage.removeItem('whcoach_company_profile_demo'));

  // what is saved
  record = await p.evaluate(() => ({ captures: CAPS.record(), qe: QEUI.record() }));
  check(
    `${device}: saved with the visit`,
    record.captures.lead === 'Retail partner' &&
      record.captures.pains.length === 3 &&
      record.captures.pains[0].rung === 'effect' &&
      record.captures.pains[0].person === 'Their daughter' &&
      record.captures.missed.join() === 'system,household' &&
      record.qe.priority === 'The upstairs bedroom is like an oven' &&
      record.qe.pains[1].quote === record.captures.pains[1].text,
    record
  );

  // no audio, all typed
  await open('x_discovery');
  await p.fill('#fv-e_top_pain', 'The bills are too high');
  await tap('[data-act=capdone]');
  check(
    `${device}: a typed pain is climbed too`,
    await p.evaluate(
      () => F.qe.sug.topic === 'bills' && F.qe.sug.stage === 'ladder' && !document.querySelector('.cap-tag')
    ),
    await text('#qeCard')
  );
  await p.evaluate(() => {
    AutoFill.setMode('off');
    F.tx.push({ sp: 'H', text: 'The den is freezing all winter.', at: clock() });
    refresh();
  });
  check(`${device}: “Off, I'll type” suggests nothing`, !(await p.locator('.cap-heard').count()));
  await p.evaluate(() => AutoFill.setMode('auto'));
  await ctx.close();
}

/* ---------- 2. console ---------- */
{
  const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
  const ctx = await browser.newContext({
    viewport: { width: 1180, height: 1000 },
    deviceScaleFactor: SHOTS ? 2 : 1,
    serviceWorkers: 'block',
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('console: ' + e));
  await block(p);
  await p.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fakeCon }));
  await p.route('**/js/config.js', async r => {
    const res = await r.fetch();
    const b = (await res.text())
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ response: res, body: b });
  });
  await p.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
  const IID = '5d0c6c0e-1111-4222-8333-944455556677';
  record.captures.outcome += ' <i>x</i>';
  const bundle = { interaction: { id: IID, started_at: '2026-12-27T20:00:00Z', track: 'sales', status: 'completed' } };
  bundle.employee = { id: 'm-t', name: 'Tech A' };
  for (const k of 'recordings consent coach notes options steps priorities scores checklist insights transcript'.split(
    ' '
  ))
    bundle[k] = [];
  bundle.field_data = Object.assign({ job: { home: 'Job 7' }, data: {} }, record);
  await p.addInitScript(b => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', 'manager');
    window.__b = b;
    window.__rpc = { interaction_bundle: async () => ({ data: window.__b, error: null }) };
  }, bundle);
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.waitForTimeout(400);
  const visit = async () => {
    await p.evaluate(iid => {
      V.view = 'visits';
      openVisit(iid);
    }, IID);
    await p.waitForSelector('#visitQe');
    await p.waitForTimeout(200);
  };
  await visit();
  const t = await p.innerText('#toldUs');
  check(
    'console: everything they told us, with the ladders and what was not asked',
    [
      'Lead source: Retail partner',
      '1. “Your techs are your own employees”',
      '#1 “The upstairs bedroom is like an oven” · their daughter',
      'Effect ✓',
      'Everyone sleeps upstairs again',
      'Quiet operation, Getting rid of hot and cold spots',
      'Not asked: System, Household',
    ].every(x => t.includes(x)),
    t
  );
  check(
    'console: it replaces the short list, and shows their words as text',
    !/In their words/i.test(await p.innerText('#visitQe')) && !(await p.locator('#toldUs i').count())
  );
  if (SHOTS) {
    await p.evaluate(() => {
      const el = document.querySelector('#toldUs');
      el.innerHTML = el.innerHTML.replace(' &lt;i&gt;x&lt;/i&gt;', '');
    });
    await p.locator('#toldUs').screenshot({ path: `${SHOTS}/console-visit.png` });
  }
  await p.evaluate(() => delete window.__b.field_data.captures);
  await visit();
  check(
    'console: an older visit keeps “In their words”',
    !(await p.locator('#toldUs').count()) && /In their words/i.test(await p.innerText('#visitQe')),
    await p.innerText('#visitQe')
  );
  const problems = await p.evaluate(() =>
    JSON.stringify(expertSeed().steps[0].fields.find(f => f.id === 'e_lead_source'))
  );
  check(
    'console: the lead source takes its choices from Company details',
    /"from":"lead_sources"/.test(problems),
    problems
  );
  await ctx.close();
}
check('no page errors', !errors.length, errors);
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILED:\n - ' + fails.join('\n - '));
  process.exit(1);
}
console.log('ALL FIELD CAPTURE CHECKS PASSED');
