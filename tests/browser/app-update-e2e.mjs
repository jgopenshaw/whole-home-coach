// Upgrade 7: the Android app offers new versions from the download link.
// A stand-in Android phone (Capacitor App plugin reports build 5) and a stand-in latest.json in Supabase Storage.
//  - a newer build shows "New version ready" with a Download link on the Today screen
//  - the same or an older build, a non-https link, or a missing latest.json: no banner
//  - not while a visit is in progress; not on iPhone; not in demo mode
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const BASE = process.env.FIELD_URL || 'http://localhost:8765/';
const fake = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
const APK = 'https://fake.supabase.co/storage/v1/object/public/app/whole-home-coach-field.apk';
const fakePhone = platform => {
  window.WHC_UPDATE_EVERY_MS = 1; // check every time the app comes back (normally at most every 3 hours)
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    Plugins: {
      App: { getInfo: async () => ({ version: '0.8.0', build: '5' }) },
      PodRecorder: {
        addListener: async () => ({ remove() {} }),
        checkMic: async () => ({ mic: 'granted' }),
        requestMic: async () => ({ mic: 'granted' }),
        micInfo: async () => ({}),
        start: async () => ({}),
        stop: async () => ({ chunks: 0, gaps: [] }),
        status: async () => ({ state: 'idle', pending: [] }),
        flush: async () => {},
        retryParked: async () => {},
        lastInterruption: async () => ({}),
        batteryStatus: async () => ({ ignoring: true, restricted: false, manufacturer: 'google', model: 'Pixel 8' }),
        requestBatteryExemption: async () => {},
        openAppSettings: async () => {},
      },
    },
  };
};
async function phone(platform, latest) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  await ctx.addInitScript(fakePhone, platform);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const L = { body: latest };
  await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ contentType: 'application/javascript', body: b });
  });
  await page.route('https://fake.supabase.co/storage/v1/object/public/app/latest.json**', r =>
    L.body
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(L.body) })
      : r.fulfill({ status: 400, body: '{"error":"not found"}' })
  );
  await page.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await page.goto(BASE);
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
  return { ctx, page, errors, L };
}
const comeBack = async page => {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(700);
};
const banner = page => page.locator('#updBanner').count();

{
  const { ctx, page, errors, L } = await phone('android', {
    version: '0.8.0-b4',
    code: 4,
    url: APK,
    at: '2026-12-11T18:00:00Z',
  });
  await comeBack(page);
  check('older build: no banner', (await banner(page)) === 0);
  L.body = { version: '0.8.0-b5', code: 5, url: APK };
  await comeBack(page);
  check('same build: no banner', (await banner(page)) === 0);
  L.body = { version: '0.9.0-b7', code: 7, url: 'http://evil.example/x.apk' };
  await comeBack(page);
  check('non-https link: no banner', (await banner(page)) === 0);
  L.body = null;
  await comeBack(page);
  check('no latest.json yet: no banner, no error', (await banner(page)) === 0 && !errors.length, errors);
  L.body = { version: '0.9.0-b7', code: 7, url: APK, at: '2026-12-11T19:00:00Z' };
  await comeBack(page);
  const t = (await banner(page)) ? await page.textContent('#updBanner') : '';
  check(
    'newer build: New version ready',
    /New version ready/.test(t) && /0\.9\.0-b7/.test(t) && /between visits/.test(t),
    t
  );
  check('Download points at the APK link', (await page.getAttribute('#updBanner a', 'href')) === APK);
  await page.locator('#updBanner').screenshot({ path: '/tmp/shots/u7-banner.png' });
  // a visit in progress: no banner on Today until the visit is done
  await page.click('[data-act=nvopen]');
  await page.fill('#nvJob', 'J-1');
  await page.click('[data-act=nvtype] >> text=Repair call');
  await page.click('[data-act=nvstart]');
  await page.waitForSelector('#consentState');
  await page.fill('#consentNames', 'Pat');
  await page.click('[data-act=consent2][data-o=yes]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(500);
  const cok = page.locator('[data-act=consentok]');
  if (await cok.count()) await cok.click();
  await page.evaluate(() => {
    setView('today');
    renderToday();
  });
  await page.waitForTimeout(300);
  check('not during a visit', (await page.locator('text=Visit in progress').count()) > 0 && (await banner(page)) === 0);
  out.errors = errors;
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}
{
  const { ctx, page, errors } = await phone('ios', { version: '0.9.0-b7', code: 7, url: APK });
  await page.waitForTimeout(5500);
  await comeBack(page);
  check('iPhone: no banner (installs come from TestFlight / the App Store)', (await banner(page)) === 0);
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}
{
  const c = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  await c.addInitScript(fakePhone, 'android');
  const p = await c.newPage();
  const e = [];
  let asked = 0;
  p.on('pageerror', x => e.push(String(x)));
  p.on('request', r => {
    if (/latest\.json/.test(r.url())) asked++;
  });
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(BASE);
  await p.waitForTimeout(6000);
  check(
    'demo mode: never checks, no banner, no errors',
    asked === 0 && (await p.locator('#updBanner').count()) === 0 && !e.length,
    { asked, e }
  );
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
