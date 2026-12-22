// Upgrade 4: Android battery setup. A stand-in for the phone's recorder plugin reports the battery state.
//  - Settings > Phone setup: "Not allowed yet", the Allow button opens Android's prompt, the tip for that brand;
//    after allowing, "Allowed" and no Allow button.
//  - Starting a recording on a phone that is not set up asks once a day, not on every recording.
//  - iPhone and the browser: no Phone setup card. Demo mode unchanged.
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

const fakePhone = platform => {
  const L = {},
    R = (window.__rec = {
      starts: [],
      asked: 0,
      settings: 0,
      battery: { ignoring: false, restricted: false, manufacturer: 'samsung', model: 'SM-A156U', sdk: 34 },
    });
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    Plugins: {
      PodRecorder: {
        addListener: async (ev, f) => {
          (L[ev] = L[ev] || []).push(f);
          return { remove() {} };
        },
        checkMic: async () => ({ mic: 'granted' }),
        requestMic: async () => ({ mic: 'granted' }),
        micInfo: async () => ({ input: 'Phone microphone', external: false }),
        start: async o => {
          R.starts.push(o.recordingId);
          R.state = 'recording';
          return {};
        },
        stop: async () => {
          R.state = 'idle';
          return { chunks: 1, durationMs: 1000, gaps: [] };
        },
        status: async () => ({ state: R.state || 'idle', pending: [] }),
        flush: async () => {},
        retryParked: async () => {},
        lastInterruption: async () => ({}),
        batteryStatus: async () => Object.assign({}, R.battery),
        requestBatteryExemption: async () => {
          R.asked++;
        },
        openAppSettings: async () => {
          R.settings++;
        },
      },
    },
  };
};
async function phone(platform) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  if (platform) await ctx.addInitScript(fakePhone, platform);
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
  await page.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory');
  await page.fill('#siEmail', 'tech.a@x.com');
  for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
    await page.click('[data-act=sisend]');
    await page.waitForTimeout(800);
  }
  await page.fill('#siCode', '123456');
  await page.click('[data-act=siverify]');
  await page.waitForSelector('[data-act=nvopen]');
  return { ctx, page, errors };
}
const settings = async page => {
  await page.evaluate(() => setView('settings'));
  await page.waitForTimeout(400);
};
const visible = page =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

/* Android, not set up */
{
  const { ctx, page, errors } = await phone('android');
  await settings(page);
  const card = (await page.locator('#phoneSetup').count()) ? await page.textContent('#phoneSetup') : '';
  check('Phone setup card shown on Android', /Phone setup/.test(card), card);
  check('says Not allowed yet', /Not allowed yet/.test(card) && /Samsung SM-A156U/.test(card), card);
  check(
    'Samsung tip with this app name',
    /Never sleeping apps > add Whole-Home Coach/.test(card) && !/Pod Coach/.test(card),
    card
  );
  await page.locator('#phoneSetup').screenshot({ path: '/tmp/shots/u4-not-allowed.png' });
  await page.click('[data-act=allowbg]');
  check("Allow opens Android's prompt", await page.evaluate(() => window.__rec.asked === 1));
  await page.click('[data-act=appsettings]');
  check('Open app settings works', await page.evaluate(() => window.__rec.settings === 1));
  // the tech chose Allow on Android's screen and comes back to the app
  await page.evaluate(() => {
    window.__rec.battery.ignoring = true;
  });
  await visible(page);
  await page.waitForTimeout(500);
  const card2 = await page.textContent('#phoneSetup');
  check(
    'after allowing: Allowed, no Allow button',
    /Allowed/.test(card2) && !/Not allowed/.test(card2) && (await page.locator('[data-act=allowbg]').count()) === 0,
    card2
  );
  await page.locator('#phoneSetup').screenshot({ path: '/tmp/shots/u4-allowed.png' });
  // background-restricted counts as not allowed
  await page.evaluate(() => {
    window.__rec.battery.restricted = true;
  });
  await visible(page);
  await page.waitForTimeout(500);
  check('background-restricted shows Not allowed yet', /Not allowed yet/.test(await page.textContent('#phoneSetup')));
  out.errors = errors;
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}

/* Android, recording on a phone that is not set up: asks once a day */
{
  const { ctx, page, errors } = await phone('android');
  const startVisit = async job => {
    await page.evaluate(() => setView('today'));
    await page.click('[data-act=nvopen]');
    await page.fill('#nvJob', job);
    await page.click('[data-act=nvtype] >> text=Repair call');
    await page.click('[data-act=nvstart]');
    await page.waitForSelector('#consentState');
    await page.fill('#consentNames', 'Pat');
    await page.click('[data-act=consent2][data-o=yes]');
    await page.click('[data-act=start]');
    await page.waitForTimeout(400);
    const cok = page.locator('[data-act=consentok]');
    if (await cok.count()) await cok.click();
    await page
      .waitForFunction(
        n => window.__rec.starts.length === n,
        (await page.evaluate(() => window.__rec.starts.length)) + 0,
        { timeout: 8000 }
      )
      .catch(() => {});
  };
  await startVisit('J-100');
  await page.waitForTimeout(1800);
  check('recording started', await page.evaluate(() => window.__rec.starts.length >= 1));
  check(
    'asked to allow background on the first recording',
    await page.evaluate(() => window.__rec.asked === 1),
    await page.evaluate(() => window.__rec.asked)
  );
  // second recording the same day (Record off, then on)
  await page.evaluate(() => {
    stopListening();
    F.micState = null;
    refresh();
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => recStart());
  await page.waitForTimeout(1800);
  check(
    'second recording started',
    await page.evaluate(() => window.__rec.starts.length >= 2),
    await page.evaluate(() => window.__rec.starts.length)
  );
  check(
    'not asked again the same day',
    await page.evaluate(() => window.__rec.asked === 1),
    await page.evaluate(() => window.__rec.asked)
  );
  // the next day it asks again
  await page.evaluate(() => {
    localStorage.setItem('whcoach_bg_nudge', JSON.stringify('Mon Jan 01 2001'));
    stopListening();
    F.micState = null;
    recStart();
  });
  await page.waitForTimeout(1800);
  check(
    'asks again on a new day',
    await page.evaluate(() => window.__rec.asked === 2),
    await page.evaluate(() => window.__rec.asked)
  );
  // set up: never asks
  await page.evaluate(() => {
    window.__rec.battery.ignoring = true;
    localStorage.removeItem('whcoach_bg_nudge');
    stopListening();
    F.micState = null;
    recStart();
  });
  await page.waitForTimeout(1800);
  check('a set-up phone is never asked', await page.evaluate(() => window.__rec.asked === 2));
  out.errors2 = errors;
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}

/* iPhone and browser: no card */
for (const platform of ['ios', null]) {
  const { ctx, page, errors } = await phone(platform);
  await settings(page);
  await page.waitForTimeout(300);
  check(`no Phone setup card (${platform || 'browser'})`, (await page.locator('#phoneSetup').count()) === 0);
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}

/* demo mode */
{
  const c = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(BASE);
  await p.waitForTimeout(1500);
  await p.evaluate(() => setView('settings'));
  await p.waitForTimeout(300);
  check('demo mode runs, no Phone setup card', !e.length && (await p.locator('#phoneSetup').count()) === 0, e);
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
