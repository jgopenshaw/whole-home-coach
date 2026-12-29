// 0.53.0, the console part of upgrade 7: the Turnovers page, how visits are run (the five measures), reviews and
// complaints added by hand, one true thing about a person, and leaving a practice visit out.
//  - signed out: sample turnovers and numbers, labeled; one sent from an iPad on the pod code shows up and is answered
//  - signed in: only the company's own; an error says so and can be tried again; a pod leader and a tech see what fits
// The iPad part is in turnovers-e2e.mjs. SHOTS=<dir> also saves the pictures.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
const base = process.env.CONSOLE_URL || 'http://localhost:8766/';
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
let n = 0;
const fails = [],
  errors = [];
const check = (name, ok, detail) => {
  n++;
  if (!ok) fails.push(`${name}: ${JSON.stringify(detail ?? '').slice(0, 600)}`);
};
const shot = async (p, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(2600); // the short message at the bottom goes away
  await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const VID = '5d0c6c0e-1111-4222-8333-944455556666';
async function open(view, role) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${view} ${role || 'demo'}: ${e}`));
  await page.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await page.addInitScript(() => {
    // what the page listens to and sends on the live link
    window.__on = {};
    window.__sent = [];
    let relay;
    Object.defineProperty(window, 'Relay', {
      configurable: true,
      get: () => relay,
      set: r => {
        const { on, send } = r;
        r.on = (k, f) => ((window.__on[k] = f), on(k, f));
        r.send = (k, m, ...x) => (window.__sent.push([k, m]), send(k, m, ...x));
        relay = r;
      },
    });
  });
  if (role) {
    await page.addInitScript(
      ([role, VID]) => {
        localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
        localStorage.setItem('fake_role', role);
        const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
        window.__turns = null;
        const turns = () =>
          (window.__turns = window.__turns || [
            {
              id: 't-1',
              rev: 1,
              visit: VID,
              kind: 'sale',
              trade: 'hvac',
              day: day(3),
              part: 'morning',
              status: 'waiting',
              at: new Date(Date.now() - 20 * 60000).toISOString(),
              from: 'Sam',
              to: 'Lee',
              to_id: 'p-lee',
              name: '<b>Rivera</b>',
              city: 'Mesa',
              job: '20418',
            },
            {
              id: 't-2',
              rev: 1,
              visit: VID,
              kind: 'test',
              trade: 'water',
              day: null,
              part: null,
              status: 'waiting',
              at: new Date().toISOString(),
              from: 'Sam',
              to: null,
              to_id: null,
              name: 'Customer',
              city: null,
              job: '20419',
            },
            {
              id: 't-3',
              rev: 1,
              visit: VID,
              kind: 'sale',
              trade: 'insulation',
              day: day(-1),
              part: 'afternoon',
              status: 'done',
              at: day(-3),
              from: 'Dana',
              to: 'Lee',
              to_id: 'p-lee',
              name: 'Okafor',
              city: 'Gilbert',
              job: '20397',
              result: { outcome: 'Sold today', added: ['Attic insulation'] },
            },
          ]);
        window.__fail = {};
        const ok = data => ({ data, error: null });
        const wrap = (fn, f) => async a => (window.__fail[fn] ? { data: null, error: window.__fail[fn] } : f(a));
        const R = {
          list_turnovers: () =>
            ok({
              list: JSON.parse(JSON.stringify(turns())),
              over: [{ id: 'o1', job: '20388', who: 'Dana', at: new Date().toISOString(), total: 3400 }],
            }),
          turnover_people: () =>
            ok([
              { id: 'p-lee', name: 'Lee', role: 'sales', sell_trades: ['hvac', 'insulation'] },
              { id: 'p-priya', name: 'Priya', role: 'sales', sell_trades: ['water'] },
              { id: 'p-new', name: 'Nora', role: 'sales', sell_trades: [] },
              { id: 'p-sam', name: 'Sam', role: 'tech', trade: 'hvac' },
            ]),
          set_turnover: a => {
            const t = turns().find(x => x.id === a.p_id);
            if (a.p_do === 'change')
              Object.assign(t, { to_id: a.p_to, to: 'Priya', day: a.p_day, part: a.p_part, status: 'waiting' });
            else t.status = a.p_do === 'cancel' ? 'canceled' : 'calendar';
            return ok(t);
          },
          visit_measures: () =>
            ok({
              since: day(-56),
              roles: {
                hvac: { visits: 10, checked: 9, asked: 10, accepted: 9, turn: 6, timed: 2, plans: 9, dated: 8 },
                sales: { visits: 4, checked: 4, asked: 4, accepted: 4, turn: 0, timed: 0, plans: 4, dated: 4 },
              },
              feedback: { all: 3, pressure: 1 },
            }),
          add_feedback: () => ok('f-new'),
          remove_feedback: () => ok(null),
          set_member_trades: () => ok(null),
          set_member_vouch: a => ok(a.p_text),
          leave_out_visit: a => ok(a.p_out),
          pilot_scoreboard: () => ok({ baseline: {}, weeks: [], pilot_total: {} }),
        };
        window.__rpc = Object.fromEntries(Object.entries(R).map(([k, f]) => [k, wrap(k, f)]));
        window.__rows = {
          visit_feedback: [
            {
              id: 'f-1',
              kind: 'review',
              said_on: day(-1),
              member_id: 'm-t',
              words: '<i>Felt</i> like a sales pitch',
              pressure: true,
            },
          ],
          visits_left_out: [],
        };
      },
      [role, VID]
    );
    await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    await page.route('**/js/config.js', async r => {
      const body = (await (await r.fetch()).text())
        .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
        .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
      r.fulfill({ contentType: 'application/javascript', body });
    });
  }
  await page.goto(base + '#' + view);
  await page.waitForTimeout(role ? 900 : 400);
  return page;
}
const text = (p, s = '#app') => p.locator(s).innerText();
const calls = (p, fn) => p.evaluate(fn => window.__sb.calls.filter(c => c[0] === fn).map(c => c[1]), fn);

async function demo() {
  const p = await open('turnovers');
  let t = await text(p);
  check(
    'demo: the page says what waits and that it is a sample',
    /2 need to go on your calendar/.test(t) && /sample turnovers/.test(t),
    t
  );
  check(
    'demo: someone to pick, and one ready',
    (await p.locator('[data-act=tpcal]').count()) === 1 && /Nobody picked yet/.test(t) && /Pick someone/.test(t),
    t
  );
  check(
    'demo: the menu shows how many wait',
    /2 waiting/.test((await text(p, '#tab-turnovers')).replace(/\s+/g, ' ')) ||
      /2/.test(await text(p, '#tab-turnovers'))
  );
  await shot(p, 'console-turnovers');
  await p.click('[data-act=tpcal]');
  t = await text(p);
  check(
    'demo: on the calendar',
    /One needs to go/.test(t) && (await p.locator('[data-turn=demo_20418]', { hasText: 'Set' }).count()) === 1,
    t
  );
  await p.click('[data-turn=demo_20421] [data-act=tpedit]');
  const who = await p.locator('#tpWho option').allTextContents();
  check(
    'only people approved for water can take a water test',
    who.includes('Priya') && !who.includes('Lee') && !who.includes('Sam'),
    who
  );
  await p.selectOption('#tpWho', { label: 'Priya' });
  await shot(p, 'console-turnover-change');
  await p.click('[data-act=tpsave]');
  check(
    'demo: picked, ready to confirm',
    (await p.locator('[data-turn=demo_20421] [data-act=tpcal]').count()) === 1,
    await text(p)
  );
  // one from an iPad on the pod code
  const ask = m => p.evaluate(m => window.__on['hh/turn/ask'](m), m);
  const sent = {
    id: 'tn-9',
    rev: 1,
    kind: 'sale',
    trade: 'hvac',
    day: '2027-02-03',
    part: 'morning',
    to: 'Lee',
    to_id: 'demo_lee',
    from: 'Sam',
    at: new Date().toISOString(),
    name: 'Nolan',
    city: 'Mesa',
    job: '777',
  };
  await ask(sent);
  check(
    'one sent from an iPad waits here',
    (await p.locator('[data-turn=tn-9] [data-act=tpcal]').count()) === 1,
    await text(p)
  );
  await p.click('[data-turn=tn-9] [data-act=tpcal]');
  const back = (await p.evaluate(() => window.__sent)).filter(x => x[0] === 'hh/turn/answer').pop();
  check(
    'and the iPad hears that it is on the calendar',
    back && back[1].id === 'tn-9' && back[1].status === 'calendar',
    back
  );
  await ask({ id: 'tn-9', gone: true });
  check('one taken back on the iPad goes away', !(await p.locator('[data-turn=tn-9]').count()));

  await p.evaluate(() => setView('scoreboard'));
  t = await text(p);
  check(
    'demo: how visits are run comes first, with sample numbers',
    /How visits are run/.test(t) &&
      /Sample numbers\./.test(t) &&
      /46 of 60/.test(t) &&
      /Turnovers are the one to work on/.test(t),
    t
  );
  check(
    'demo: the four measures by role, and the reviews',
    [
      'Completed health check',
      'Accepted the check',
      'Turnovers with a time set',
      'Plans with a next visit',
      'Technicians',
      'Plumbers',
      'Electricians',
      'Salespeople',
    ].every(x => t.includes(x)) && /1 review or complaint mentions pressure/.test(t),
    t
  );
  await shot(p, 'console-measures');
  await p.click('[data-act=msadd]');
  await p.click('[data-act=mssave]');
  check('an empty review is not saved', /Type what they said first/.test(await text(p)));
  await p.fill('[data-fb=words]', 'Nice, but it felt like a sales pitch at the end.');
  check(
    'pressure is suggested, and says why',
    (await p.isChecked('[data-fb=pressure]')) && /Suggested because of “sales pitch”/.test(await text(p, '#fbWhy')),
    await text(p, '#fbWhy')
  );
  await shot(p, 'console-review');
  await p.uncheck('[data-fb=pressure]');
  await p.locator('[data-fb=words]').pressSequentially(' Pushy.');
  check('the leader decides: typing more does not tick it again', !(await p.isChecked('[data-fb=pressure]')));
  await p.click('[data-act=mssave]');
  check(
    'demo: it is in the list',
    /Pushy/.test(await text(p, '#fbList')) && (await p.locator('#fbList .pill.warn').count()) === 1
  );
  await p.click('[data-act=msback]');
  await p.click('[data-act=mstab][data-v=results]');
  check(
    'Results still opens the pilot scoreboard, and back',
    /Pilot scoreboard/.test(await text(p)) && (await p.locator('.ms-tabs .on', { hasText: 'Results' }).count()) === 1
  );
  await p.click('[data-act=mstab][data-v=how]');
  check('back to how visits are run', (await p.locator('#measures').count()) === 1);
}

async function manager() {
  const p = await open('turnovers', 'manager');
  let t = await text(p);
  check(
    'signed in: only the company’s own',
    /<b>Rivera<\/b>, Mesa/.test(t) && !/example|sample/i.test(t) && /2 need/.test(t),
    t
  );
  check('no name: the job number stands in', /Job 20419/.test(t), t);
  check('how the second visit went', /Visit done/.test(t) && /Added: Attic insulation/.test(t), t);
  check('fixed the same day over the limit', /20388/.test(t) && /\$3,400/.test(t), t);
  await p.click('[data-turn=t-1] [data-act=tpcal]');
  await p.waitForTimeout(200);
  check(
    'on the calendar is saved',
    JSON.stringify(await calls(p, 'set_turnover')) === JSON.stringify([{ p_id: 't-1', p_do: 'calendar' }]),
    await calls(p, 'set_turnover')
  );
  await p.click('[data-turn=t-2] [data-act=tpedit]');
  const who = await p.locator('#tpWho option').allTextContents();
  check(
    'a water test: only people approved for water, not someone with no trades picked',
    who.length === 2 && who[1] === 'Priya',
    who
  );
  await p.selectOption('#tpWho', 'p-priya');
  await p.fill('#tpDay', '2027-02-03');
  await p.selectOption('#tpPart', 'evening');
  await p.evaluate(() => (window.__fail.set_turnover = { code: '22023', message: 'pick a day from today on' }));
  await p.click('[data-act=tpsave]');
  await p.waitForTimeout(200);
  check(
    'an error stays on the form, in plain words',
    /Pick a day from today on\./.test(await text(p, '#turnForm')),
    await text(p)
  );
  await p.evaluate(() => (window.__fail = {}));
  await p.selectOption('#tpWho', 'p-priya');
  await p.fill('#tpDay', '2027-02-03');
  await p.selectOption('#tpPart', 'evening');
  await p.click('[data-act=tpsave]');
  await p.waitForTimeout(200);
  const last = (await calls(p, 'set_turnover')).pop();
  check(
    'the change is saved',
    last.p_do === 'change' && last.p_to === 'p-priya' && last.p_day === '2027-02-03' && last.p_part === 'evening',
    last
  );
  check(
    'and waits to be confirmed',
    (await p.locator('[data-turn=t-2] [data-act=tpcal]').count()) === 1,
    await text(p)
  );
  await p.evaluate(() => {
    window.__fail.list_turnovers = { message: 'x' };
    return TURNPAGE.load(true);
  });
  check(
    'no connection: says so, keeps the list',
    /didn’t load/.test(await text(p)) && (await p.locator('[data-turn=t-1]').count()) === 1
  );

  await p.evaluate(() => setView('scoreboard'));
  await p.waitForTimeout(400);
  t = await text(p);
  check(
    'signed in: the company’s numbers, never the sample',
    /13 of 14/.test(t) && /2 of 6/.test(t) && !/Sample/.test(t) && !/46 of 60/.test(t),
    t
  );
  check('a role with nothing yet shows a dash', (await p.locator('tr[data-m=checked] td').nth(3).innerText()) === '–');
  await p.selectOption('#msWeeks', '12');
  await p.waitForTimeout(200);
  check('the time can change', (await calls(p, 'visit_measures')).pop().p_weeks === 12);
  await p.evaluate(() => ((window.__fail.visit_measures = { message: 'x' }), setView('scoreboard')));
  await p.selectOption('#msWeeks', '4');
  await p.waitForTimeout(200);
  check(
    'no connection: says so, never a made-up number',
    /didn’t load/.test(await text(p)) && !/ of \d/.test(await text(p)),
    await text(p)
  );
  await p.evaluate(() => (window.__fail = {}));
  await p.click('[data-act=msreload]');
  await p.waitForTimeout(200);
  check('and tries again', /13 of 14/.test(await text(p)));
  await p.click('[data-act=mslist]');
  await p.waitForTimeout(200);
  t = await text(p, '#fbList');
  check('the reviews, as typed, about whom', /<i>Felt<\/i> like a sales pitch/.test(t) && /about Tech A/.test(t), t);
  await p.click('[data-act=msask]');
  await p.click('[data-act=msdel]');
  await p.waitForTimeout(200);
  check('deleting asks first', (await calls(p, 'remove_feedback'))[0].p_id === 'f-1');
  await p.click('[data-act=msadd]');
  await p.fill('[data-fb=words]', 'They were pushy');
  await p.selectOption('[data-fb=kind]', 'complaint');
  await p.selectOption('[data-fb=who]', 'm-t');
  await p.click('[data-act=mssave]');
  await p.waitForTimeout(200);
  const f = (await calls(p, 'add_feedback'))[0];
  check(
    'a complaint is saved',
    f && f.p_kind === 'complaint' && f.p_member === 'm-t' && f.p_words === 'They were pushy' && f.p_pressure === true,
    f
  );

  await p.evaluate(() => {
    RECS.team.members.find(m => m.id === 'm-t').sell_trades = ['hvac'];
    setView('team');
  });
  await p.click('[data-act=tradesedit][data-id=m-t]');
  await p.fill('#tmVouch', 'Tech A has designed over 400 systems here.');
  await shot(p, 'console-team');
  await p.click('[data-act=tradessave]');
  await p.waitForTimeout(300);
  const v = (await calls(p, 'set_member_vouch'))[0];
  check(
    'one true thing is saved with the trades',
    v && v.p_member === 'm-t' && /400 systems/.test(v.p_text) && (await calls(p, 'set_member_trades')).length === 1,
    v
  );
}

async function visitPage() {
  const p = await open('visits', 'lead');
  const html = await p.evaluate(
    VID => VISITNUM.visitHTML({ id: VID, status: 'completed', field_data: { data: { v_lead: 'tuneup' } } }),
    VID
  );
  await p.evaluate(h => ($('#app').innerHTML = h), html);
  await p.waitForTimeout(100);
  const again = await p.evaluate(
    VID => VISITNUM.visitHTML({ id: VID, status: 'completed', field_data: { data: { v_lead: 'tuneup' } } }),
    VID
  );
  await p.evaluate(h => ($('#app').innerHTML = h), again);
  check('a finished visit counts until a leader says otherwise', await p.isChecked('#msCount input'));
  await p.uncheck('#msCount input');
  await p.waitForTimeout(100);
  const c = (await calls(p, 'leave_out_visit'))[0];
  check('a practice visit can be left out', c && c.p_id === VID && c.p_out === true, c);
  const none = await p.evaluate(() => [
    VISITNUM.visitHTML({ id: 'a', status: 'completed', field_data: { data: {} } }),
    VISITNUM.visitHTML({ id: 'b', status: 'in_progress', field_data: { data: { v_lead: 'tuneup' } } }),
    VISITNUM.visitHTML({ id: 'c', status: 'completed' }),
  ]);
  check(
    'not on other templates or unfinished visits',
    none.every(x => x === ''),
    none
  );
  await p.evaluate(() => setView('scoreboard'));
  await p.waitForTimeout(400);
  check('a pod leader has no pod to pick', !(await p.locator('#msTeam').count()));
  await p.click('[data-act=msadd]');
  await p.fill('[data-fb=words]', 'Fine');
  await p.click('[data-act=mssave]');
  check('a pod leader says who it is about', /Pick who it’s about/.test(await text(p)));
}

async function tech() {
  const p = await open('turnovers', 'tech');
  check(
    'a tech has no Turnovers page',
    /for pod leaders, managers and admins/.test(await text(p)) && !(await calls(p, 'list_turnovers')).length
  );
  await p.evaluate(() => setView('scoreboard'));
  check(
    'or measures',
    /for pod leaders, managers and admins/.test(await text(p)) && !(await calls(p, 'visit_measures')).length
  );
}

for (const f of [demo, manager, visitPage, tech])
  await f().catch(e => fails.push(`${f.name} stopped: ${String(e).slice(0, 500)}`));
await browser.close();
if (errors.length) fails.push('page errors: ' + errors.join(' | '));
if (fails.length) {
  console.error(`measures: ${fails.length} of ${n} checks failed\n- ${fails.join('\n- ')}`);
  process.exit(1);
}
console.log(`measures: ${n} checks passed`);
