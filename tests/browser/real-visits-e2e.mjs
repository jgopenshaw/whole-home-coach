// Upgrade 1: real visits only, and every coach question goes to the real pod leader.
// Signed in (fake backend): no sample jobs, the new-visit form validates, starting saves the external job id,
// the customer name goes only to the customers table, consent runs, coach questions get no scripted or
// simulated answer, safety words are flagged, a 2-minute nudge when the leader's console is open,
// the real leader's answer arrives, failed checks are system notes, demo-only controls are hidden.
// Demo mode (no backend): unchanged.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const BASE = process.env.FIELD_URL || 'http://localhost:8765/';
const fake = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + (detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};

/* ---------------- signed in ---------------- */
{
  const ctx = await browser.newContext({ viewport: { width: 420, height: 880 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ contentType: 'application/javascript', body: b });
  });
  await page.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
  await page.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(BASE);
  await page.waitForSelector('#siEmail');
  await page.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory'); // app finished starting
  await page.fill('#siEmail', 'tech.a@x.com');
  for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
    await page.click('[data-act=sisend]');
    await page.waitForTimeout(800);
  }
  await page.waitForSelector('#siCode');
  await page.fill('#siCode', '123456');
  await page.click('[data-act=siverify]');
  await page.waitForSelector('[data-act=nvopen]');
  await page.waitForTimeout(400);
  const today = await page.textContent('#app');
  check(
    'no sample jobs',
    (await page.locator('[data-act=openjob]').count()) === 0 &&
      !/Alvarez|Demo conversation|Mock data|Demo data/.test(today),
    today.slice(0, 300)
  );
  check('leader real first name on Today', /Pod leader:? Rosa/.test(today), today.slice(0, 200));
  await page.screenshot({ path: '/tmp/shots/u1-today.png', fullPage: true });

  // the form validates required fields
  await page.click('[data-act=nvopen]');
  check('state pre-filled when the company works in one state', (await page.inputValue('#nvState')) === 'AZ');
  await page.selectOption('#nvState', '');
  await page.click('[data-act=nvstart]');
  const errs = await page.locator('.nv-err').allTextContents();
  check(
    'form requires job, type and state',
    errs.length === 3 && /job number/i.test(errs[0]) && /visit type/i.test(errs[1]) && /state/i.test(errs[2]),
    errs
  );
  await page.fill('#nvJob', 'bad;job');
  await page.click('[data-act=nvstart]');
  check(
    'job number format checked',
    /letters, numbers/i.test((await page.locator('.nv-err').first().textContent()) || '')
  );
  await page.screenshot({ path: '/tmp/shots/u1-form-errors.png', fullPage: true });
  await page.fill('#nvJob', 'ST-48213');
  await page.click('[data-act=nvtype] >> text=Repair call');
  await page.fill('#nvLast', 'Nakamura');
  await page.fill('#nvCity', 'Mesa');
  await page.selectOption('#nvState', 'CA');
  await page.click('[data-act=nvstart]');

  // consent runs with the state from the form (CA = every party must agree)
  await page.waitForSelector('#consentState');
  check('consent state comes from the form', (await page.inputValue('#consentState')) === 'CA');
  check('start blocked until consent', await page.locator('[data-act=start]').isDisabled());
  const brief = await page.textContent('.brief');
  check(
    'brief shows the real job, no sample lead note',
    /ST-48213/.test(brief) && /Repair call/.test(brief) && !/booked this call|\(mock\)/.test(brief),
    brief.slice(0, 300)
  );
  await page.fill('#consentNames', 'Ana, Ken');
  await page.click('[data-act=consent2][data-o=yes]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(400);
  const cok = page.locator('[data-act=consentok]');
  if (await cok.count()) await cok.click();

  // demo-only controls hidden
  check('no Fill demo values', (await page.locator('[data-act=demofill]').count()) === 0);
  await page.evaluate(() => {
    F.coachOpen = true;
    F.sheetTab = 'ask';
    renderField();
  });
  check('no suggested questions', (await page.locator('[data-act=suggest],[data-act=suggestk]').count()) === 0);

  // a coach question: nothing answers in the leader's place
  await page.evaluate(() => {
    window.WHC_LEAD_WAIT_MS = 1500;
    LIVE._lo = LIVE.leaderOnline;
    LIVE.leaderOnline = () => true;
  }); // console open (relays are blocked in tests), short wait
  await page.fill('#coachIn', 'Can I offer 10% off if they sign today?');
  await page.press('#coachIn', 'Enter');
  await page.waitForTimeout(3500);
  let coach = await page.evaluate(() => F.coach.map(m => ({ from: m.from, text: m.text, safety: !!m.safety })));
  check('no scripted AI or simulated leader reply', !coach.some(m => m.from === 'ai' || m.from === 'lead'), coach);
  check(
    'question sent to the real leader by name',
    coach.some(m => m.from === 'sys' && /Sent to Rosa/.test(m.text)),
    coach
  );
  check(
    '2-minute nudge when the console is open',
    coach.some(m => m.from === 'sys' && /No answer from Rosa after 2 minutes\. Keep going.*call Rosa/.test(m.text)),
    coach
  );
  check('no discount applied', await page.evaluate(() => !F.leadDiscount));
  check('waiting shows on the leader console feed', await page.evaluate(() => LIVE.snapshot().waiting === true));
  await page.screenshot({ path: '/tmp/shots/u1-waiting.png' });

  // console closed: told at once
  await page.evaluate(() => {
    LIVE.leaderOnline = () => false;
  });
  await page.fill('#coachIn', 'Where is the shutoff for this unit?');
  await page.press('#coachIn', 'Enter');
  await page.waitForTimeout(300);
  coach = await page.evaluate(() => F.coach.slice(-2).map(m => ({ from: m.from, text: m.text })));
  check(
    'console closed: keep going and call',
    /console is not open right now.*Keep going.*call Rosa/.test(coach[1].text),
    coach
  );

  // safety words are flagged
  for (const q of [
    'I smell gas by the furnace',
    'CO alarm went off',
    'there were sparks at the panel',
    'there is a burning smell upstairs',
  ]) {
    await page.fill('#coachIn', q);
    await page.press('#coachIn', 'Enter');
    await page.waitForTimeout(150);
  }
  const safe = await page.evaluate(() =>
    F.coach
      .filter(m => m.from === 'me')
      .slice(-4)
      .map(m => !!m.safety)
  );
  check('safety words flagged', safe.every(Boolean), safe);
  check('safety flag on the live feed', await page.evaluate(() => LIVE.snapshot().safety === true));
  await page.fill('#coachIn', 'Is the coil dirty enough to clean?');
  await page.press('#coachIn', 'Enter');
  await page.waitForTimeout(150);
  check(
    'calm question not flagged',
    await page.evaluate(() => !F.coach.filter(m => m.from === 'me').slice(-1)[0].safety)
  );

  // the real leader answers through the live link
  await page.evaluate(() => LIVE.inbox({ type: 'msg', text: 'Hold the price; no discount today.' }));
  coach = await page.evaluate(() => ({ last: F.coach[F.coach.length - 1], typing: F.typing, wait: F.waitQ }));
  check(
    'real leader answer arrives and ends the wait',
    coach.last.from === 'lead' &&
      coach.last.text === 'Hold the price; no discount today.' &&
      !coach.typing &&
      !coach.wait,
    coach
  );

  // failed check and CO: system notes, never AI or leader
  await page.evaluate(() => {
    F.coachOpen = false;
    const s = visibleSteps().find(x => x.fields.some(f => f.type === 'check' && f.rec));
    const f = s.fields.find(f => f.type === 'check' && f.rec);
    setCheck(f.id, { r: 'fail' });
    const co = fieldById('f_co');
    if (co) setCheck('f_co', { r: 'fail', v: '35' });
  });
  const notes = await page.evaluate(() => F.coach.slice(-2).map(m => ({ from: m.from, text: m.text })));
  check(
    'failed check is a system note',
    notes.some(m => m.from === 'sys' && /Finding logged/.test(m.text)) &&
      !notes.some(m => m.from === 'ai' || m.from === 'lead'),
    notes
  );
  await page.waitForTimeout(2600);
  check(
    'CO alert is a system note with no simulated leader reply',
    (await page.evaluate(() => !F.coach.some(m => m.from === 'lead' && /furnace off/.test(m.text)))) &&
      (await page.evaluate(() => F.coach.some(m => m.from === 'sys' && /CO reading 35 ppm/.test(m.text))))
  );

  // saved rows: external job id on the visit, customer name only in customers
  await page.evaluate(() => {
    if (window.VS) VS.capture();
    return Backend.flush();
  });
  await page.waitForTimeout(800);
  const sb = await page.evaluate(() => window.__sb.writes);
  const inter = sb.filter(w => w.table === 'interactions').flatMap(w => w.rows);
  const cust = sb.filter(w => w.table === 'customers').flatMap(w => w.rows);
  check(
    'visit saved with the external job id',
    inter.length > 0 && inter.every(r => r.external_job_id === 'ST-48213') && inter[0].location_state === 'CA',
    inter.map(r => [r.external_job_id, r.location_state])
  );
  check(
    'customer name only in the customers table',
    cust.some(r => r.name === 'Nakamura' && r.city === 'Mesa') && !JSON.stringify(inter).includes('Nakamura'),
    { cust: cust.map(r => r.name), inInteractions: JSON.stringify(inter).includes('Nakamura') }
  );
  check(
    'customer name not sent over the live link',
    !JSON.stringify(await page.evaluate(() => LIVE.snapshot())).includes('Nakamura')
  );
  const consent = sb.filter(w => w.table === 'consent_events').flatMap(w => w.rows);
  check(
    'consent recorded',
    consent.some(c => c.decision === 'granted' && c.state === 'CA'),
    consent.map(c => [c.decision, c.state])
  );

  // Today lists the tech's own visits from the database
  await page.evaluate(() => {
    F.screen = 'sync';
    persistVisit();
    setView('today');
    loadMyVisits();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: '/tmp/shots/u1-today-after.png', fullPage: true });
  check(
    'settings has no demo conversation option',
    await (async () => {
      await page.evaluate(() => setView('settings'));
      await page.waitForTimeout(300);
      return (await page.locator('input[name=lm][value=demo]').count()) === 0;
    })()
  );
  out.signedInErrors = errors;
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}

/* ---------------- demo mode: unchanged ---------------- */
{
  const ctx = await browser.newContext({ viewport: { width: 420, height: 880 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(BASE);
  await page.waitForSelector('[data-act=openjob]');
  check('demo: sample appointments still listed', (await page.locator('[data-act=openjob]').count()) > 0);
  await page.click('[data-act=openjob] >> nth=0');
  await page.waitForSelector('[data-act=start]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(300);
  check('demo: Fill demo values still there', (await page.locator('[data-act=demofill]').count()) === 1);
  await page.evaluate(() => {
    window.WHC_LEAD_WAIT_MS = 500;
    ask('Can I take 10% off if they sign today?', SCRIPTS.present[0]);
  });
  await page.waitForTimeout(4500);
  const c = await page.evaluate(() => F.coach.map(m => m.from));
  check('demo: scripted coach and simulated leader unchanged', c.includes('lead'), c);
  out.demoErrors = errors;
  if (errors.length) fails.push('demo page errors: ' + errors.join(' | '));
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
