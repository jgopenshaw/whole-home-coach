// Sign-in by link: Supabase's standard email (on a project without custom SMTP) holds a link, not a 6-digit code.
//  - the code request asks Supabase to send the link back to this same page
//  - opening the link signs the person in, and the session part of the address is removed
//  - an expired link, or an email that is on no team, says so on the sign-in screen
//  - the console's sign-in screen says the same
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 400);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 400));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g|supabase\.co\/realtime/, r => r.abort());
const live = async (page, fake) => {
  await block(page);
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
// 1. asking for a code sends the link back to this page
{
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await live(p, fakeField);
  await p.goto(FIELD + '?x=1');
  await p.waitForSelector('#siEmail');
  check(
    'field: the sign-in screen mentions the link',
    /or a sign-in link: open the link on this device/.test(await p.textContent('.signin'))
  );
  await p.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory');
  await p.fill('#siEmail', 'tech.a@x.com');
  for (let i = 0; i < 3 && !(await p.locator('#siCode').count()); i++) {
    await p.click('[data-act=sisend]');
    await p.waitForTimeout(600);
  }
  const otp = await p.evaluate(() => window.__sb.calls.find(c => c[0] === 'otp'));
  check(
    'field: the link comes back to this page',
    otp && otp[2] && otp[2].emailRedirectTo === new URL(FIELD).origin + '/' && otp[2].shouldCreateUser === true,
    otp
  );
  check('no page errors (1)', !errors.length, errors);
  await ctx.close();
}
// 2. opening the link signs in and tidies the address
{
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => {
    if (!sessionStorage.getItem('once')) {
      sessionStorage.setItem('once', '1');
      localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    }
  });
  await live(p, fakeField);
  await p.goto(FIELD + '#access_token=abc&expires_in=3600&refresh_token=r&token_type=bearer&type=magiclink');
  await p.waitForSelector('[data-act=nvopen]', { timeout: 8000 }).catch(() => {});
  check(
    'field: the link signs in',
    (await p.evaluate(() => Backend.status().signedIn)) && !(await p.locator('#siEmail').count())
  );
  check('field: the session is taken out of the address', !/access_token/.test(p.url()), p.url());
  check('no page errors (2)', !errors.length, errors);
  await ctx.close();
}
// 3. an expired link says so
{
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await live(p, fakeField);
  await p.goto(
    FIELD + '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  await p.waitForSelector('#siErr', { timeout: 8000 }).catch(() => {});
  check(
    'field: an expired link says to ask for a new one',
    /expired or was already used\. Ask for a new one/.test(await p.textContent('#siErr').catch(() => '')) &&
      !/error_description/.test(p.url()),
    p.url()
  );
  check('no page errors (3)', !errors.length, errors);
  await ctx.close();
}
// 4. a link for an email that is on no team signs out and says why (console)
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    window.__rpc = { my_member: async () => ({ data: null, error: null }) };
  });
  await live(p, fakeCon);
  await p.goto(CON + '#access_token=abc&type=signup');
  await p.waitForSelector('#csiErr', { timeout: 8000 }).catch(() => {});
  check(
    'console: the link for an email on no team says so',
    /not on a team yet/.test(await p.textContent('#csiErr').catch(() => '')) &&
      /open the link in this browser/.test(await p.textContent('#app')),
    await p.textContent('#app').catch(() => '')
  );
  check(
    'console: signed out again',
    await p.evaluate(() => !Backend.status().signedIn && !localStorage.getItem('fake_session'))
  );
  check('no page errors (4)', !errors.length, errors);
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL SIGN-IN LINK CHECKS PASSED');
