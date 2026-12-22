// Upgrade 11: leader console Settings > Transcript vocabulary.
//  - a pod leader sees the company's list, edits it and saves it (one word per line)
//  - a refused save shows the reason
//  - a tech sees the list read-only, with no Save button
//  - demo mode: no card, no errors
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const base = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fake = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
async function consolePage(role, live = true) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (live) {
    await page.addInitScript(r => {
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
      localStorage.setItem('fake_role', r);
      let saved = ['Comfort Club'];
      window.__rpc = {
        get_vocabulary: async () => ({ data: saved, error: null }),
        set_vocabulary: async ({ p_terms }) =>
          p_terms.includes('REFUSE')
            ? { data: null, error: { message: 'pod leaders, managers and admins only' } }
            : ((saved = p_terms), { data: saved, error: null }),
      };
    }, role);
    await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    await page.route('**/js/config.js', async r => {
      const res = await r.fetch();
      let b = await res.text();
      b = b
        .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
        .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
      r.fulfill({ contentType: 'application/javascript', body: b });
    });
  }
  await page.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(base);
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    V.view = 'settings';
    renderSettings();
  });
  await page.waitForTimeout(500);
  return { ctx, page, errors };
}
{
  const { ctx, page, errors } = await consolePage('lead');
  await page
    .waitForFunction(
      () => document.querySelector('#vocabText') && document.querySelector('#vocabText').value === 'Comfort Club',
      null,
      { timeout: 5000 }
    )
    .catch(() => {});
  check('leader sees the saved list', (await page.inputValue('#vocabText')) === 'Comfort Club');
  await page.fill('#vocabText', 'Comfort Club\nPeace of Mind Plan\n\n  Pure Air whole-home filter  ');
  await page.click('[data-act=vocabsave]');
  await page.waitForSelector('text=Saved 3 words', { timeout: 5000 }).catch(() => {});
  const call = (await page.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'set_vocabulary').pop();
  check(
    'save sends one word per line, trimmed, blanks dropped',
    JSON.stringify(call && call[1].p_terms) ===
      JSON.stringify(['Comfort Club', 'Peace of Mind Plan', 'Pure Air whole-home filter']),
    call
  );
  check('shows "Saved 3 words"', (await page.locator('text=Saved 3 words').count()) === 1);
  await page.locator('#vocabCard').screenshot({ path: '/tmp/shots/u11-vocab.png' });
  await page.fill('#vocabText', 'REFUSE');
  await page.click('[data-act=vocabsave]');
  await page.waitForTimeout(400);
  check(
    'a refused save shows the reason',
    /Not saved: pod leaders, managers and admins only/.test(await page.textContent('#vocabCard'))
  );
  check('no page errors (leader)', !errors.length, errors);
  await ctx.close();
}
{
  const { ctx, page, errors } = await consolePage('tech');
  await page.waitForSelector('#vocabText', { timeout: 5000 }).catch(() => {});
  check(
    'tech sees the list read-only',
    (await page.locator('#vocabText').count()) === 1 &&
      (await page.locator('#vocabText').isDisabled()) &&
      (await page.inputValue('#vocabText')) === 'Comfort Club'
  );
  check(
    'tech has no Save button',
    (await page.locator('[data-act=vocabsave]').count()) === 0 &&
      /Your pod leader sets these/.test(await page.textContent('#vocabCard'))
  );
  check('no page errors (tech)', !errors.length, errors);
  await ctx.close();
}
{
  const { ctx, page, errors } = await consolePage('lead', false);
  check(
    'demo mode: no vocabulary card, no errors',
    (await page.locator('#vocabCard').count()) === 0 && !errors.length,
    errors
  );
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
