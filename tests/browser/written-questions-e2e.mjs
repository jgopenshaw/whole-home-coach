// Questions the AI wrote (0.46.0).
//  - The phone, on Discovery of The Expert in the Room: an AI question looks as before (a readable AI tag, no new
//    buttons), counts as the coach's own once asked, and leaves a clean copy with the visit; none after consent is gone
//  - The phone, a question the company added: every rep gets it on that step, filled with this homeowner's person,
//    without the AI, and never when nobody was named
//  - The console: the review list, Change wording, Not this one, Add to library, Remove and Put it back; the template's
//    questions by step; outside AI off; nothing to review; a failed load or save; a team lead; the demo's sample
//  SHOTS=<folder> also saves the screenshots used in the pull request.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/',
  SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  errors = [];
const check = (name, ok, detail) => {
  console.log((ok ? 'pass ' : 'FAIL ') + name);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const BED = 'What does bedtime look like for {{person}} on the hottest nights?';
const added = {
  id: 'co.e1',
  set: 'discovery',
  source: 'engine',
  added_at: '2026-12-27T20:00:00Z',
  stage: 'ladder',
  rung: 'effect',
  topic: 'comfort',
  track: 'sales',
  text: BED,
  fit: [],
};

/** A signed-in page on a fake server. init runs before the app loads. */
async function open(url, fake, viewport, init, arg) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  if (fake) {
    const body = readFileSync(new URL(fake, import.meta.url), 'utf8');
    await p.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body }));
    await p.route('**/js/config.js', async r => {
      const res = await r.fetch();
      const b = (await res.text())
        .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
        .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
      r.fulfill({ contentType: 'application/javascript', body: b });
    });
    await p.route('https://fake.supabase.co/**', r =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    );
  }
  await p.addInitScript(init || (() => {}), arg);
  await p.goto(url);
  if (fake) await p.waitForFunction(() => window.Backend && Backend.status().signedIn && Backend.me());
  await p.waitForTimeout(500);
  return p;
}
const shot = (p, sel, name) => (SHOTS ? p.locator(sel).screenshot({ path: `${SHOTS}/${name}.png` }) : null);

/* ---------- 1. the phone ---------- */
{
  const p = await open(FIELD, './fake-supabase.js', { width: 390, height: SHOTS ? 1200 : 844 }, () => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    window.__fn = { questions: async () => ({ data: window.__ai || { ok: true, status: 'off' }, error: null }) };
  });
  const start = () =>
    p.evaluate(() => {
      useProcess(expertSeed());
      F = freshVisit({ id: 'J-46', home: 'Job 46', track: 'sales', real: true });
      F.consent = 'yes';
      F.iid = Backend.uuid();
      F.screen = 'step';
      F.data = { e_situation: 'done' };
      F.idx = visibleSteps().findIndex(s => s.id === 'x_discovery');
      V.view = 'visit';
      render();
    });
  const say = (sp, text) =>
    p.evaluate(
      ([sp, text]) => {
        F.tx.push({ at: clock(), sp, text, si: curStep().id, step: curStep().title, o: {} });
        refresh();
      },
      [sp, text]
    );
  const q = async () => (await p.textContent('#qeQ').catch(() => '')).trim();
  const saved = () => p.evaluate(() => VS.fieldData().written);
  const AI = 'What does bedtime look like for your daughter on the hottest nights?';
  await p.evaluate(question => {
    window.__ai = {
      ok: true,
      status: 'answered',
      question,
      rung: 'effect',
      topic: 'household',
      why: 'They named their daughter',
      alternates: [],
    };
  }, AI);
  await start();
  await say('R', 'Where in the home is it uncomfortable?');
  await say('H', "My daughter's room is like an oven at night.");
  await p.waitForSelector('#qeAi', { timeout: 3000 }).catch(() => {});
  check("the AI's question shows, marked AI", (await q()) === AI, await q());
  const pill = await p.evaluate(() => {
    const lum = c => {
      const [r, g, b] = c.match(/[\d.]+/g).map(x => {
        const v = x / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const s = getComputedStyle(document.querySelector('#qeAi')),
      [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });
  check('the AI tag is readable on the dark card', pill >= 4.5, pill);
  const buttons = await p.$$eval('#qeCard button', b => b.map(x => x.textContent.trim()));
  check(
    'no new buttons for the rep',
    buttons.every(x => ['Quiet', 'Asked it', 'Other wording'].includes(x)),
    buttons
  );
  check('nothing is kept before it is asked', (await saved()) === undefined);
  await shot(p, '#qeCard', 'phone-ai-question');
  await p.evaluate(() => (window.__ai = { ok: true, status: 'off' }));
  await p.click('[data-act=qeasked]');
  await say('H', 'She sleeps on the couch with a fan going, she is exhausted.');
  check(
    'it counted as Effect: the coach moves to Future',
    /Future/.test(await p.textContent('#qeCard .eyebrow')),
    await q()
  );
  let w = await saved();
  check(
    'the visit carries the clean copy, with no word of theirs',
    w.length === 1 && w[0].text === BED && w[0].opened && !/daughter|couch|oven/.test(JSON.stringify(w)),
    w
  );
  await p.evaluate(() => (F.consent = 'no'));
  check('nothing is kept once consent is taken back', (await saved()) === undefined);

  // a question the company added: no AI needed
  await p.evaluate(lib => Questions.applyLibrary(lib), { added: [added] });
  await start();
  await say('R', 'Where in the home is it uncomfortable?');
  await say('H', "It's hot upstairs and my mom sleeps up there.");
  check(
    "a later visit shows it with this homeowner's person, without the AI tag",
    (await q()) === 'What does bedtime look like for your mom on the hottest nights?' &&
      !(await p.locator('#qeAi').count()),
    await q()
  );
  await shot(p, '#qeCard', 'phone-later-visit');
  await start();
  await say('R', 'Where in the home is it uncomfortable?');
  await say('H', "It's like an oven upstairs.");
  check(
    'held back when nobody was named',
    !/bedtime/.test(await p.textContent('#qeCard')) && (await q()).length > 5,
    await q()
  );
  await p.context().close();
}

/* ---------- 2. the console, signed in ---------- */
const Q2 = {
  key: 'b'.repeat(32),
  text: 'You said {{quote}}. Who notices it first?',
  stage: 'ladder',
  rung: 'effect',
  topic: 'any',
  visits: 2,
  opened: 1,
};
const Q3 = {
  key: 'c'.repeat(32),
  text: 'What would a normal night look like for {{person}} if that were fixed?',
  stage: 'ladder',
  rung: 'fix',
  topic: 'any',
  visits: 1,
  opened: 1,
};
const Q1 = { key: 'a'.repeat(32), text: BED, stage: 'ladder', rung: 'effect', topic: 'comfort', visits: 3, opened: 3 };
const consolePage = (role, opts, viewport) =>
  open(
    CON,
    './fake-supabase-console.js',
    viewport || { width: 390, height: 844 },
    ([role, o]) => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      localStorage.setItem('fake_role', role);
      const base = {
        id: 'co.1',
        stage: 'frame',
        topic: 'general',
        rung: null,
        track: 'sales',
        text: 'What brought you to call us this week?',
        fit: [],
      };
      window.__rows = {
        tenants: [
          { id: 't1', name: 'Demo Home Services', states: ['AZ'], question_library: { hidden: [], added: [base] } },
        ],
      };
      window.__list = { outside_ai: o.outside_ai !== false, questions: o.questions || [] };
      const lib = () => Backend.me().tenant.question_library;
      window.__rpc = {
        review_engine_questions: async () =>
          window.__down
            ? { data: null, error: { message: 'no signal' } }
            : { data: JSON.parse(JSON.stringify(window.__list)), error: null },
        set_question_library: async a => ({ data: a.p_lib, error: null }),
        dismiss_engine_question: async () => ({ data: null, error: null }),
        add_engine_question: async a => {
          if (window.__fail) return { data: null, error: { message: 'that question is no longer on the list' } };
          const q = window.__list.questions.find(x => x.key === a.p_key);
          const row = {
            id: 'co.e1',
            set: 'discovery',
            source: 'engine',
            added_at: '2026-12-27T20:00:00Z',
            stage: q.stage,
            rung: q.rung,
            topic: a.p_topic,
            track: 'sales',
            text: a.p_text,
            fit: [],
          };
          return { data: Object.assign({}, lib(), { added: lib().added.concat(row) }), error: null };
        },
      };
    },
    [role, opts]
  );
const show = async p => {
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.scope = 'company';
    ACT.admtab({ dataset: { v: 'questions' } });
  });
  await p.waitForSelector('#qlCard');
  await p.waitForTimeout(200);
};
const text = (p, sel) => p.locator(sel).innerText();
const calls = (p, fn) => p.evaluate(fn => window.__sb.calls.filter(c => c[0] === fn).map(c => c[1]), fn);
{
  const p = await consolePage('manager', { questions: [Q1, Q2, Q3] });
  await show(p);
  let t = (await text(p, '#qwList li >> nth=0')).replace(/\s+/g, ' ');
  check(
    'the list: the question with its blank, where it is used, how it did, the closest one, three buttons',
    /What does bedtime look like for the person they named on the hottest nights\?/.test(t) &&
      /Discovery · The ladder · Effect/.test(t) &&
      /Asked on 3 visits\. The homeowner opened up on 3\./.test(t) &&
      /Closest one you have: How does that affect the person they named\?/.test(t) &&
      /Add to library Change wording Not this one/.test(t),
    t
  );
  check('one visit reads "1 visit"', /Asked on 1 visit\./.test(await text(p, '#qwList')));
  const small = await p.$$eval('#qwCard .btn', b => b.filter(x => x.getBoundingClientRect().height < 52).length);
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('on an iPhone: full-size buttons and nothing off the side', !small && wide <= 0, [small, wide]);
  await shot(p, '#qwCard', 'console-review-phone');

  // change the wording
  await p.click(`[data-act=qwedit][data-key="${Q2.key}"]`);
  check(
    'change wording: the blank reads as words',
    (await p.inputValue('#qwText')) === 'You said [their words]. Who notices it first?'
  );
  await p.fill('#qwText', "Don't you think it should be fixed?");
  check(
    'a question that breaks a rule cannot be added',
    (await p.isDisabled('#qwSave')) && !/Passes/.test(await text(p, '#qwCheck')),
    await text(p, '#qwCheck')
  );
  await p.fill('#qwText', 'What does <b>[their dog]</b> do?');
  check(
    'an unknown blank cannot be added, and what is typed is never read as HTML',
    (await p.isDisabled('#qwSave')) && !(await p.locator('#qwPreview b').count())
  );
  await p.fill('#qwText', 'Who does that bother first?');
  await p.evaluate(() => $('#qwText').setSelectionRange(0, 0));
  await p.click('[data-act=qwput][data-k=quote]');
  check(
    'Words puts the blank where the cursor is',
    (await p.inputValue('#qwText')) === '[their words]Who does that bother first?'
  );
  await p.fill('#qwText', 'You said [their words]. Who does that bother first?');
  check(
    'the check and the example follow the typing',
    /Passes the six rules/.test(await text(p, '#qwCheck')) &&
      (await text(p, '#qwPreview')) === '“You said ‘it never cools down’. Who does that bother first?”',
    await text(p, '#qwPreview')
  );
  await shot(p, '#qwCard', 'console-change-wording');
  // a failure keeps what they typed
  await p.evaluate(() => (window.__fail = true));
  await p.click('#qwSave');
  await p.waitForSelector('.qw-err');
  check('a save that fails says so and keeps the wording', /bother first/.test(await p.inputValue('#qwText')));
  await p.evaluate(() => (window.__fail = false));
  await p.click('#qwSave');
  await p.waitForSelector('#qwDone');
  const add = (await calls(p, 'add_engine_question')).pop();
  check(
    'it is added in the new wording',
    add.p_key === Q2.key && add.p_text === 'You said {{quote}}. Who does that bother first?',
    add
  );
  t = (await text(p, '#qwExpert')).replace(/\s+/g, ' ');
  check(
    'it shows beside the template questions of its step, marked Yours',
    /You said their words\. Who does that bother first\? Written by the coach, added Dec 27 Yours Remove How is that affecting you\? Template/.test(
      t
    ),
    t
  );
  check(
    'it says what happens next',
    /Added\. Phones pick it up the next time they open the app\./.test(await text(p, '#qwDone'))
  );
  check('and it is off the list', (await p.locator('#qwList li').count()) === 2);
  await shot(p, '#qwExpert', 'console-library-phone');

  // saving the general library keeps it
  const first = await p.evaluate(() => Questions.QE_LIBRARY.find(q => q.stage === 'frame').id);
  await p.click(`#qlList [data-act=qlhide][data-id="${first}"]`);
  await p.click(`[data-act=qwadd][data-key="${Q3.key}"]`);
  await p.waitForSelector('#qwDone');
  check('adding one keeps changes not saved yet', (await p.locator('[data-act=qlsave]').count()) === 1);
  await p.click('[data-act=qlsave]');
  await p.waitForTimeout(200);
  let lib = (await calls(p, 'set_question_library')).pop().p_lib;
  check(
    'saving the general library keeps the coach’s questions and their place',
    lib.hidden[0] === first &&
      lib.added.length === 3 &&
      lib.added.filter(x => x.set === 'discovery' && x.added_at).length === 2,
    lib
  );
  check(
    'the general library does not list them',
    !/bother first/.test(await text(p, '#qlCard')) && /1 yours/.test(await text(p, '#qlCount'))
  );

  // remove, and put it back
  await p.evaluate(() => (Backend.me().tenant.question_library.added.length = 2)); // one of them is enough here
  await show(p);
  await p.evaluate(() => document.querySelector('[data-act=qwremove]').click());
  await p.waitForSelector('#qwDone');
  lib = (await calls(p, 'set_question_library')).pop().p_lib;
  check(
    'Remove takes it off every phone',
    /Removed/.test(await text(p, '#qwDone')) && lib.added.length === 1 && !lib.added[0].set,
    lib
  );
  await p.click('[data-act=qwundo]');
  await p.waitForFunction(() => /Put back/.test(document.querySelector('#qwDone')?.textContent || ''));
  check('Put it back puts it back', (await calls(p, 'set_question_library')).pop().p_lib.added.length === 2);

  // not this one
  await p.click(`[data-act=qwno][data-key="${Q1.key}"]`);
  await p.waitForFunction(() => /off the list/.test(document.querySelector('#qwDone')?.textContent || ''));
  check(
    'Not this one takes it off for good',
    (await calls(p, 'dismiss_engine_question')).pop().p_key === Q1.key &&
      !(await p.locator(`li[data-key="${Q1.key}"]`).count())
  );
  // the template's other steps, read only
  await p.click('[data-act=qwstep][data-s=objections]');
  check(
    "the template's questions are read only, and none shows a raw placeholder",
    !(await p.locator('#qwExpert li .btn').count()) &&
      !/\{|\}|undefined/.test(await p.evaluate(() => document.querySelector('#qwExpert').textContent))
  );
  for (const s of ['arrive', 'introduction', 'contract', 'discovery', 'findings', 'options', 'checkin', 'close']) {
    await p.click(`[data-act=qwstep][data-s=${s}]`);
    const raw = await p.evaluate(() => document.querySelector('#qwExpert').textContent);
    if (/\{|\}|undefined/.test(raw)) check('no raw placeholder: ' + s, false, raw.match(/.{30}(\{|undefined).{30}/));
  }
  await p.context().close();
}
{
  const p = await consolePage('admin', { questions: [Q1, Q2] }, { width: 1280, height: 900 });
  await show(p);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/console-computer.png`, fullPage: false });
  await p.evaluate(() => (window.__list = { outside_ai: false, questions: [] }));
  await show(p);
  check(
    'outside AI off: it says why there is nothing',
    /Outside AI is off for your company/.test(await text(p, '#qwCard'))
  );
  await p.evaluate(() => (window.__list = { outside_ai: true, questions: [] }));
  await show(p);
  check(
    'nothing to review: it says when there will be',
    /Nothing to review/.test(await text(p, '#qwCard')) && !/Sample/.test(await text(p, '#qwCard'))
  );
  await p.evaluate(() => (window.__down = true));
  await show(p);
  check('a list that does not load says so', /did not load/.test(await text(p, '#qwCard')));
  await p.evaluate(() => {
    window.__down = false;
  });
  await p.click('[data-act=qwretry]');
  await p.waitForFunction(() => /Nothing to review/.test(document.querySelector('#qwCard').textContent));
  await p.context().close();
}
{
  const p = await consolePage('lead', { questions: [Q1] }, { width: 1280, height: 900 });
  await show(p);
  check(
    'a team lead sees the template questions, not the review list',
    !(await p.locator('#qwCard').count()) &&
      (await p.locator('#qwExpert').count()) === 1 &&
      !(await calls(p, 'review_engine_questions')).length
  );
  await p.context().close();
}
/* ---------- 3. the demo ---------- */
{
  const p = await open(CON, null, { width: 390, height: 844 });
  await show(p);
  check(
    'demo: one question, marked Sample',
    /Sample/.test(await text(p, '#qwCard')) && (await p.locator('#qwList li').count()) === 1
  );
  await p.click('[data-act=qwadd]');
  await p.waitForSelector('#qwDone');
  await p.reload();
  await p.waitForTimeout(500);
  await show(p);
  check(
    'demo: adding it lasts in this browser',
    /Nothing to review/.test(await text(p, '#qwCard')) &&
      /1 yours/.test(await p.evaluate(() => document.querySelector('#qwExpert').textContent))
  );
  await p.context().close();
}
check('no page errors', !errors.length, errors);
await browser.close();
if (fails.length) {
  console.log('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL WRITTEN QUESTIONS CHECKS PASSED');
