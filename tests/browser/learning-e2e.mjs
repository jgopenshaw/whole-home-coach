// Upgrade 33: the learning loop.
//  - at sign-in the app reads question_yield() and the engine ranks questions with it
//  - Settings > Question library: "Learn from our calls" with the totals; each question shows what it opened, marked
//    "working" or "rarely opens"; a manager can switch learning off, saved with the library
//  - demo: says learning starts once calls are recorded
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 600);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 600));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g|supabase\.co\/realtime/, r => r.abort());
const signedIn = async (page, fake) => {
  await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ response: res, body: b });
  });
  await page.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
};
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await signedIn(p, fakeCon);
  await p.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', 'manager');
    window.__rows = {
      tenants: [
        { id: 't1', name: 'Pilot Co', states: ['AZ'], question_library: { hidden: [], added: [], learn: true } },
      ],
    };
    window.__rpc = {
      question_yield: async () => ({
        data: {
          on: true,
          days: 180,
          calls: 31,
          questions: {
            'frame.general.-.s1': { n: 30, opened: 24, by: {} },
            'frame.general.-.s2': { n: 30, opened: 3, by: {} },
            'frame.general.-.s3': { n: 4, opened: 1, by: {} },
          },
        },
        error: null,
      }),
      set_question_library: async a => ({ data: Object.assign({}, a.p_lib, { updated_at: 'now' }), error: null }),
    };
  });
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.waitForFunction(() => window.QYIELD, null, { timeout: 5000 }).catch(() => {});
  check(
    'sign-in: the yield is read and the engine uses it',
    await p.evaluate(
      () =>
        Questions.yieldBonus('frame.general.-.s1') > 0 &&
        Questions.yieldBonus('frame.general.-.s2') < 0 &&
        Questions.yieldBonus('frame.general.-.s3') === 0
    )
  );
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'questions';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForSelector('#qlLearn');
  check(
    'library: learning totals',
    /Learning from 31 calls: 64 answers to library questions, 44% opened something/.test(
      await p.textContent('#qlLearn')
    ),
    await p.textContent('#qlLearn')
  );
  const row = id => p.textContent(`#qlList .ql-row[data-id="${id}"]`);
  check(
    'library: each question shows what it opened, working or rarely opens',
    /opened 24 of 30 answers \(80%\) · working, asked more/.test(await row('frame.general.-.s1')) &&
      /opened 3 of 30 answers \(10%\) · rarely opens, asked less/.test(await row('frame.general.-.s2')) &&
      /opened 1 of 4 answers \(25%\) · learning/.test(await row('frame.general.-.s3')),
    [await row('frame.general.-.s1'), await row('frame.general.-.s2')]
  );
  await p
    .locator('#qlCard')
    .screenshot({ path: '/tmp/shots/u33-library.png' })
    .catch(() => {});
  await p.uncheck('#qlLearnOn');
  await p.click('[data-act=qlsave]');
  await p.waitForTimeout(200);
  const call = await p.evaluate(() => window.__sb.calls.filter(c => c[0] === 'set_question_library').pop());
  check(
    'manager: switch learning off, saved with the library, nothing moves',
    call && call[1].p_lib.learn === false && (await p.evaluate(() => Questions.yieldBonus('frame.general.-.s1') === 0)),
    call
  );
  check('no page errors', !errors.length, errors);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'questions';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForSelector('#qlLearn');
  check(
    'demo: learning starts once calls are recorded',
    /Once calls are recorded/.test(await p.textContent('#qlLearn')) && !errors.length,
    errors
  );
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL LEARNING CHECKS PASSED');
