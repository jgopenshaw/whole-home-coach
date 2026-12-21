// Upgrade 6: phones report their own problems and check in, for the daily health report.
//  - a signed-in phone checks in (app version, platform, model, background recording, updates waiting)
//  - a row the database refuses is reported as save_refused, with customer details scrubbed out of the error text
//  - an app error is reported as js_error; a recording the phone stopped is reported as recording_stopped
//  - reports are capped at 30 an hour; demo mode sends nothing
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const BASE = process.env.FIELD_URL || 'http://localhost:8765/';
const fake = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
const fakePhone = () => {
  const L = {},
    R = (window.__rec = { starts: [] });
  R.emit = (ev, e) => (L[ev] || []).forEach(f => f(e));
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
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
          R.cur = o.recordingId;
          return {};
        },
        stop: async () => {
          R.state = 'idle';
          return { chunks: 1, durationMs: 1000, gaps: [] };
        },
        status: async () => ({
          state: R.state || 'idle',
          recordingId: R.cur,
          pending: [
            { recordingId: 'x', waiting: 2 },
            { recordingId: 'y', waiting: 1, parked: true },
          ],
        }),
        flush: async () => {},
        retryParked: async () => {},
        lastInterruption: async () => ({}),
        batteryStatus: async () => ({
          ignoring: false,
          restricted: false,
          manufacturer: 'samsung',
          model: 'SM-A156U',
          sdk: 34,
        }),
        requestBatteryExemption: async () => {},
        openAppSettings: async () => {},
      },
    },
  };
};
const ctx = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
await ctx.addInitScript(fakePhone);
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
const rows = t =>
  page.evaluate(
    t =>
      JSON.parse(localStorage.getItem('fake_ok') || '[]')
        .filter(x => x.table === t)
        .flatMap(x => x.rows),
    t
  );
const waitRows = async (t, f, ms = 8000) => {
  const s = Date.now();
  while (Date.now() - s < ms) {
    const r = await rows(t);
    if (r.some(f)) return r.filter(f);
    await page.waitForTimeout(150);
  }
  return [];
};

// check-in after start (the app does it 3 s after opening; a reload counts as opening)
await page.reload();
await page.waitForSelector('[data-act=nvopen]');
const ci = await waitRows('member_devices', () => true, 9000);
const d = ci[ci.length - 1] || {};
check('phone checks in', ci.length >= 1, ci);
check(
  'check-in has version, platform, model, background state',
  d.app_version && d.platform === 'android' && d.model === 'samsung SM-A156U' && d.background_ok === false,
  d
);
check('check-in counts audio waiting and refused', d.audio_waiting === 2 && d.audio_refused === 1, d);
check(
  'check-in has no customer fields',
  !Object.keys(d).some(k => /name|email|phone|address|customer|job/i.test(k)),
  Object.keys(d)
);

// a refused row is reported, scrubbed
await page.evaluate(() => {
  const sb = Backend.db();
  const orig = sb.from;
  sb.from = t => {
    const o = orig(t);
    if (t !== 'scores') return o;
    o.upsert = async () => ({
      data: null,
      error: {
        message:
          'new row violates check constraint "scores_total_check". Failing row contains (Jane Smith, jane@home.com, 480-555-1212)',
        code: '23514',
      },
      status: 400,
    });
    return o;
  };
  Backend.put('scores', [{ id: 'sc-1', interaction_id: 'v-1', total: 999 }], 'id');
});
const sr = await waitRows('client_errors', r => r.kind === 'save_refused');
const msg = (sr[0] && sr[0].message) || '';
check('refused row reported', sr.length === 1 && sr[0].context.table === 'scores', sr);
check('customer details scrubbed from the report', !/Jane|jane@|555/.test(msg) && /check constraint/.test(msg), msg);
out.scrubbed = msg;
check(
  'scrub: key values and long quotes',
  await page.evaluate(() => {
    const a = Backend.scrub('duplicate key value violates unique constraint. Key (email)=(pat@x.com) already exists');
    const b = Backend.scrub('Unexpected token in "The customer said the furnace makes a banging noise at night"');
    return !/pat@x\.com/.test(a) && /Key \(email\)=\(removed\)/.test(a) && !/banging/.test(b);
  })
);

// an app error and a stopped recording are reported
await page.evaluate(() =>
  setTimeout(() => {
    throw new Error('boom in test');
  }, 0)
);
check(
  'app error reported',
  (await waitRows('client_errors', r => r.kind === 'js_error' && /boom in test/.test(r.message))).length === 1
);
await page.evaluate(() => {
  window.__rec.cur = 'rec-9';
  window.__rec.state = 'idle';
});
await page.click('[data-act=nvopen]');
await page.fill('#nvJob', 'J-55');
await page.click('[data-act=nvtype] >> text=Repair call');
await page.click('[data-act=nvstart]');
await page.waitForSelector('#consentState');
await page.fill('#consentNames', 'Pat');
await page.click('[data-act=consent2][data-o=yes]');
await page.click('[data-act=start]');
await page.waitForTimeout(400);
const cok = page.locator('[data-act=consentok]');
if (await cok.count()) await cok.click();
await page.waitForFunction(() => window.__rec.starts.length >= 1, null, { timeout: 8000 });
await page.evaluate(() =>
  window.__rec.emit('state', {
    recordingId: window.__rec.cur,
    state: 'stopped',
    message: 'The microphone stopped working',
  })
);
const rs = await waitRows('client_errors', r => r.kind === 'recording_stopped');
check(
  'stopped recording reported',
  rs.length === 1 && rs[0].context.recording_id && /microphone/.test(rs[0].message),
  rs
);
check(
  'reports carry no tenant or member from the phone side beyond the sign-in',
  rs.every(r => !('tenant_id' in r) && !('member_id' in r)),
  rs
);

// at most 30 reports an hour
await page.evaluate(() => {
  for (let i = 0; i < 60; i++) Backend.report('test_flood', 'n' + i, {});
});
await page.waitForTimeout(1500);
const flood = (await rows('client_errors')).filter(r => r.kind === 'test_flood').length;
check('reports capped at 30 an hour', flood > 0 && flood <= 30 - 3, flood);
out.errors = errors.filter(e => !/boom in test/.test(e));
if (out.errors.length) fails.push('page errors: ' + out.errors.join(' | '));
await ctx.close();

/* demo mode sends nothing and has no errors */
{
  const c = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(BASE);
  await p.waitForTimeout(4000);
  check(
    'demo mode: no check-in, no errors',
    !e.length && (await p.evaluate(() => !Backend.on && Backend.status().waiting === 0)),
    e
  );
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
