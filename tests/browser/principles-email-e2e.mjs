// Part 21: the follow-up email (phone card with notes; console view) and the AI guiding principles editor.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const signedIn = async (page, fake) => {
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
};
const NOTES = {
  built_on: [{ customer_need: 'Upstairs too hot', our_answer: 'Explains the weak capacitor and the coil cleaning' }],
  three_questions: {
    right_company: 'Showed the readings',
    right_solution: 'Ties the repair to the upstairs',
    fair_price: 'Options as presented',
  },
  back_pocket: [
    {
      concern: 'Price',
      guiding_question: 'What were you hoping to invest?',
      answer: 'The repair option starts at the price you saw',
    },
  ],
  check_before_sending: ['Confirm the Thursday time'],
};
const COMM = {
  purpose: 'followup',
  status: 'draft',
  text: 'Hi, it is Tech A. Thanks for having me out.',
  email_subject: 'Your capacitor and the upstairs heat',
  email_body: 'Hi,\n\nThank you for having me out today. The upstairs heat was the main thing.\n\nTech A',
  email_notes: NOTES,
};

// ---------- phone, signed in ----------
{
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('phone: ' + e));
  await signedIn(page, fakeField);
  await page.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(FIELD);
  await page.waitForSelector('#siEmail');
  await page.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory');
  await page.fill('#siEmail', 'tech.a@x.com');
  for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
    await page.click('[data-act=sisend]');
    await page.waitForTimeout(800);
  }
  await page.fill('#siCode', '123456');
  await page.click('[data-act=siverify]');
  await page.waitForSelector('[data-act=nvopen]');
  await page.click('[data-act=nvopen]');
  await page.fill('#nvJob', 'J-8100');
  await page.click('[data-act=nvtype] >> text=Tune-up');
  await page.click('[data-act=nvstart]');
  await page.waitForSelector('#consentState');
  await page.fill('#consentNames', 'Pat');
  await page.click('[data-act=consent2][data-o=yes]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(400);
  const cok = page.locator('[data-act=consentok]');
  if (await cok.count()) await cok.click();
  await page.evaluate(c => {
    window.__rows = {
      insights: [
        {
          id: 1,
          kind: 'summary',
          payload: { headline: 'Weak capacitor', findings: [], safety_flags: [], cares_about: [], options_shown: [] },
        },
        { id: 2, kind: 'communication', payload: c },
      ],
    };
    window.__opened = [];
    FU.opener = u => window.__opened.push(u);
    window.__rpc = { mark_followup_sent: async a => ({ data: { status: 'sent' }, error: null }) };
    F.screen = 'sync';
    F.sync = { done: 1, copied: true };
    setView('visit');
  }, COMM);
  await page.waitForSelector('#fuEmail', { timeout: 20000 });
  const em = await page.textContent('#fuEmail');
  check(
    'phone: its own email card, with subject and body to edit',
    (await page.locator('#fuEmail input[data-fus]').count()) === 1 &&
      /Thank you for having me out today/.test(await page.inputValue('#fuEmail textarea'))
  );
  check(
    'phone: "Check before sending" and concerns to have ready (a guiding question each)',
    /Check before sending:\s*Confirm the Thursday time/.test(em) &&
      /Concerns to have ready \(1\)/.test(em) &&
      /What were you hoping to invest\?/.test(em)
  );
  await page.locator('#fuEmail').screenshot({ path: '/tmp/shots/p21-email.png' });
  await page.fill('#fuEmail input[data-fus]', 'Your visit and Thursday');
  await page.fill('#fuEmail textarea', 'Hi,\n\nThanks again. See you Thursday at 5:30.\n\nTech A');
  await page.click('#fuEmail [data-act=fuemail]');
  await page.waitForTimeout(400);
  const url = decodeURIComponent((await page.evaluate(() => window.__opened))[0] || '');
  check(
    'phone: Email it sends the edited subject and body',
    url.startsWith('mailto:') &&
      url.includes('subject=Your visit and Thursday') &&
      url.includes('See you Thursday at 5:30.'),
    url
  );
  const mark = (await page.evaluate(() => window.__sb.calls))
    .filter(c => c[0] === 'rpc' && c[1] === 'mark_followup_sent')
    .pop();
  check(
    'phone: recorded as sent by email, with the edited words',
    mark && mark[2].p_channel === 'email' && /5:30/.test(mark[2].p_text),
    mark
  );
  await ctx.close();
}
// ---------- phone, demo ----------
{
  const c = await browser.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push('demo: ' + e));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(FIELD);
  await p.waitForTimeout(1200);
  await p.evaluate(() => {
    F = freshVisit(JOBS[0]);
    F.data.f_fu = 'Thu 5:30 PM';
    F.screen = 'sync';
    F.sync = { done: 99 };
    setView('visit');
  });
  await p.waitForTimeout(400);
  check(
    'demo: a sample email card, marked "Sample"',
    (await p.locator('#fuEmail').count()) === 1 && /Sample/.test(await p.textContent('#fuEmail .q-label'))
  );
  await c.close();
}
// ---------- console ----------
async function consolePage(role, own) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push('console ' + role + ': ' + e));
  await p.addInitScript(
    ([role, own, comm]) => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      localStorage.setItem('fake_role', role);
      window.__rows = { tenants: [{ ai_principles: own || null }] };
      window.__fn = {
        followup: async b =>
          b.action === 'principles'
            ? { data: { ok: true, default: 'Our foundation: care, honesty and quality.\nBUILT-IN' }, error: null }
            : { data: {}, error: null },
      };
      window.__rpc = {
        set_ai_principles: async a => ({ data: (a.p_text || '').trim() || null, error: null }),
        set_ai_company: async a => ({
          data: { facts: (a.p_facts || '').trim() || null, avoid: a.p_avoid },
          error: null,
        }),
        interaction_bundle: async () => ({
          data: {
            interaction: { id: 'i1', started_at: new Date().toISOString(), track: 'tech', status: 'completed' },
            employee: { id: 'm1', name: 'Jordan Ellis' },
            field_data: { job: { home: 'Job 1' } },
            recordings: [],
            transcript: [],
            consent: [],
            steps: [],
            checklist: [],
            coach: [],
            notes: [],
            options: [],
            priorities: [],
            scores: [],
            insights: [
              {
                kind: 'summary',
                source: 'ai',
                payload: {
                  headline: 'Weak capacitor',
                  findings: [],
                  safety_flags: [],
                  cares_about: [],
                  options_shown: [],
                },
              },
              { kind: 'communication', source: 'ai', payload: comm },
            ],
          },
          error: null,
        }),
      };
    },
    [role, own, COMM]
  );
  await signedIn(p, fakeCon);
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  return p;
}
{
  const p = await consolePage('manager', '');
  await p.evaluate(() => {
    V.view = 'visits';
    openVisit('i1');
  });
  await p.waitForSelector('#sumEmail', { timeout: 6000 });
  const t = await p.textContent('#sumEmail');
  check(
    'console: the email with its notes on the visit page',
    /Email: Your capacitor and the upstairs heat/.test(t) &&
      /Check before sending:\s*Confirm the Thursday time/.test(t) &&
      /Upstairs too hot: Explains the weak capacitor/.test(t) &&
      /Right company:\s*Showed the readings/.test(t) &&
      /Price · ask: What were you hoping to invest\?/.test(t)
  );
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'values';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForSelector('#prinCard', { timeout: 6000 });
  await p.waitForTimeout(400);
  check(
    'console: principles card says "Built-in" when the company has none',
    /Built-in/.test(await p.textContent('#prinCard h3'))
  );
  await p.click('[data-act=prinopen]');
  await p.waitForSelector('#prinText');
  check('console: shows the built-in text to start from', /BUILT-IN/.test(await p.inputValue('#prinText')));
  await p.click('[data-act=prinsave]');
  await p.waitForTimeout(400);
  let call = (await p.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'set_ai_principles').pop();
  check(
    'console: saving the built-in text unchanged keeps the company on the built-in',
    call && call[1].p_text === '',
    call
  );
  await p.click('[data-act=prinopen]');
  await p.waitForSelector('#prinText');
  await p.fill('#prinText', 'We fix it right the first time. Licensed in three trades since our founding.');
  await p.click('[data-act=prinsave]');
  await p.waitForTimeout(400);
  call = (await p.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'set_ai_principles').pop();
  check(
    "console: a manager saves the company's own principles",
    call &&
      /fix it right/.test(call[1].p_text) &&
      /Your own/.test(await p.textContent('#prinCard h3')) &&
      /Saved/.test(await p.textContent('#prinCard'))
  );
  await p.locator('#prinCard').screenshot({ path: '/tmp/shots/p21-principles.png' });
  // Part 22: approved facts and the don't-say list
  check(
    'console: empty facts say the AI makes no company claims; examples are placeholders only',
    /If this and Company details are empty, the AI makes no claims about your company/.test(
      await p.textContent('#prinCard')
    ) &&
      (await p.inputValue('#factsText')) === '' &&
      /\[year\]/.test(await p.getAttribute('#factsText', 'placeholder'))
  );
  await p.fill('#factsText', 'Licensed for heating and cooling, plumbing and electrical.');
  await p.fill('#avoidText', "We'll beat anyone's price\n\n  I understand  ");
  await p.click('[data-act=factsave]');
  await p.waitForTimeout(400);
  const fc = (await p.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'set_ai_company').pop();
  check(
    'console: a manager saves the facts and the phrases (one per line, blanks dropped)',
    fc &&
      fc[1].p_facts.startsWith('Licensed') &&
      JSON.stringify(fc[1].p_avoid) === JSON.stringify(["We'll beat anyone's price", 'I understand']) &&
      /Saved/.test(await p.textContent('#factsMsg')),
    fc
  );
}
{
  const p = await consolePage('lead', 'We fix it right the first time.');
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'values';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForSelector('#prinCard', { timeout: 6000 });
  await p.waitForTimeout(400);
  check(
    'console: a pod leader reads the principles but cannot change them',
    (await p.locator('#prinText[disabled]').count()) === 1 && !(await p.locator('[data-act=prinsave]').count())
  );
  check(
    'console: a pod leader cannot change the facts or phrases',
    (await p.locator('#factsText[disabled]').count()) === 1 &&
      (await p.locator('#avoidText[disabled]').count()) === 1 &&
      !(await p.locator('[data-act=factsave]').count())
  );
}
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
