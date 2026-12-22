// Upgrade 3: the tech is told when a recording stops, and refused audio can be sent again.
// The phone's recorder (the native PodRecorder plugin) is replaced by a fake that behaves like it:
//  - the recorder stops mid-visit (microphone failure, or Android closed the app): the visit says so, the
//    Record switch shows "Not recording · Stopped at …", and one tap starts a fresh recording for the same visit;
//  - the app is reopened after Android closed it: the stop is shown in the visit;
//  - audio the server refused: Settings shows "Audio not sent" with Try again, which hands it back to the uploader.
// The Android parts (alarm every 3 minutes, notification, microphone read errors) run only on a real phone.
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

// a stand-in for the phone's recorder plugin
const fakeRecorder = () => {
  const L = {},
    R = (window.__rec = { starts: [], retried: 0, state: 'idle', parked: [], interruption: null });
  R.emit = (ev, e) => (L[ev] || []).forEach(f => f(e));
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    Plugins: {
      PodRecorder: {
        addListener: async (ev, f) => {
          (L[ev] = L[ev] || []).push(f);
          return {
            remove() {
              L[ev] = (L[ev] || []).filter(x => x !== f);
            },
          };
        },
        checkMic: async () => ({ mic: 'granted' }),
        requestMic: async () => ({ mic: 'granted' }),
        micInfo: async () => ({ input: 'Phone microphone', external: false }),
        start: async o => {
          R.starts.push(o.recordingId);
          R.state = 'recording';
          R.cur = o.recordingId;
          return { input: 'Phone microphone', external: false };
        },
        stop: async () => {
          R.state = 'idle';
          return { chunks: 2, durationMs: 60000, gaps: [] };
        },
        status: async () => ({
          state: R.state,
          recordingId: R.cur,
          pending: R.parked
            .map(p => Object.assign({ parked: true }, p))
            .concat([{ recordingId: 'up-1', waiting: 1, uploaded: 2 }]),
        }),
        flush: async () => {},
        retryParked: async () => {
          R.retried++;
          R.parked = [];
        },
        lastInterruption: async () => {
          const n = R.interruption;
          R.interruption = null;
          return n || {};
        },
      },
    },
  };
};

const ctx = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
await ctx.addInitScript(fakeRecorder);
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
check('runs as the phone app (fake recorder)', await page.evaluate(() => Rec.native));
await page.fill('#siEmail', 'tech.a@x.com');
for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
  await page.click('[data-act=sisend]');
  await page.waitForTimeout(800);
}
await page.fill('#siCode', '123456');
await page.click('[data-act=siverify]');
await page.waitForSelector('[data-act=nvopen]');

// a real visit, consent given, recording on
await page.click('[data-act=nvopen]');
await page.fill('#nvJob', 'J-7731');
await page.click('[data-act=nvtype] >> text=Repair call');
await page.click('[data-act=nvstart]');
await page.waitForSelector('#consentState');
await page.fill('#consentNames', 'Pat');
await page.click('[data-act=consent2][data-o=yes]');
await page.click('[data-act=start]');
await page.waitForTimeout(400);
const cok = page.locator('[data-act=consentok]');
if (await cok.count()) await cok.click();
await page.evaluate(() => {
  F.coachOpen = false;
  renderField();
});
// recording starts with the visit (consent given)
await page.waitForFunction(() => window.__rec.starts.length === 1 && Rec.active() && F.recOn, null, { timeout: 8000 });
const firstId = await page.evaluate(() => window.__rec.starts[0]);
check('recording started', !!firstId);

// 1. the phone stops the recording mid-visit
await page.evaluate(() => {
  window.__rec.state = 'idle';
  window.__rec.emit('state', {
    recordingId: window.__rec.cur,
    state: 'stopped',
    message: 'The microphone stopped working',
  });
});
await page.waitForTimeout(300);
const tx = await page.evaluate(() => F.tx.map(x => x.cue || '').join(' | '));
check(
  'visit says the recording stopped',
  /Recording stopped at .*The microphone stopped working.*saved\. Turn Record back on/.test(tx),
  tx.slice(-300)
);
const bar = await page.textContent('.recbar');
check(
  'Record switch shows Not recording, stopped at',
  /Not recording/.test(bar) && /Stopped at \d{1,2}:\d{2} ?(AM|PM)?\. Tap to turn it back on/.test(bar),
  bar
);
check('recorder no longer counted as active', await page.evaluate(() => !Rec.active()));
await page.locator('.recbar').screenshot({ path: '/tmp/shots/u3-stopped.png' });

// one tap on the bar starts a fresh recording for the same visit
await page.click('.recbar [data-act=rec].recinfo');
await page.waitForTimeout(600);
const starts = await page.evaluate(() => window.__rec.starts);
check('one tap starts a fresh recording', starts.length === 2 && starts[1] !== starts[0], starts);
check(
  'recording on again',
  await page.evaluate(() => Rec.active() && recState() !== 'error'),
  await page.evaluate(() => [recState(), F.micState])
);
const opens = await page.evaluate(() =>
  (window.__sb.calls || [])
    .filter(c => /recording\?action=start/.test(c[1] || ''))
    .map(c => c[2] && c[2].interaction_id)
);
check('both recordings opened for the same visit', opens.length === 2 && opens[0] && opens[0] === opens[1], opens);

// 2. Android closed the app; it is reopened during the visit
await page.evaluate(() => {
  window.__rec.interruption = {
    recordingId: window.__rec.cur,
    reason: 'The phone closed Whole-Home Coach while it was recording',
    at: Date.now() - 120000,
  };
  window.__rec.state = 'idle';
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await page.waitForTimeout(400);
const tx2 = await page.evaluate(() => F.tx.map(x => x.cue || '').filter(c => /Recording stopped/.test(c)));
check('reopened app shows the stop in the visit', tx2.length === 2 && /closed Whole-Home Coach/.test(tx2[1]), tx2);
check(
  'the stop is shown once only',
  await page.evaluate(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 300));
    return F.tx.filter(x => /Recording stopped/.test(x.cue || '')).length === 2;
  })
);

// 3. audio the server refused
await page.evaluate(() => {
  window.__rec.parked = [{ recordingId: 'old-1', waiting: 3, status: 404 }];
  accountCard._p = 0;
  setView('settings');
});
await page.waitForSelector('#audioNotSent', { timeout: 5000 }).catch(() => {});
const ans = (await page.locator('#audioNotSent').count()) ? await page.textContent('#audioNotSent') : '';
check(
  'Settings shows Audio not sent',
  /3 audio pieces the server refused/.test(ans) && /still on this phone/.test(ans),
  ans
);
const up = await page.textContent('#upAudio');
check('refused pieces are not counted as waiting', /1 audio piece waiting/.test(up), up);
await page.locator('.card.set').first().screenshot({ path: '/tmp/shots/u3-audio-not-sent.png' });
await page.click('[data-act=retryaudio]');
await page.waitForTimeout(300);
check('Try again hands them back to the uploader', await page.evaluate(() => window.__rec.retried === 1));
check('Audio not sent cleared', (await page.locator('#audioNotSent').count()) === 0);
out.errors = errors;
if (errors.length) fails.push('page errors: ' + errors.join(' | '));
await ctx.close();

/* demo mode: no recorder, nothing changes */
{
  const c2 = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  const p = await c2.newPage();
  const e2 = [];
  p.on('pageerror', e => e2.push(String(e)));
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(BASE);
  await p.waitForTimeout(1500);
  check('demo mode runs', /Demo data|Sample/.test(await p.textContent('body')) && !e2.length, e2);
  await p.evaluate(() => setView('settings'));
  await p.waitForTimeout(300);
  check('demo Settings has no Audio not sent', (await p.locator('#audioNotSent').count()) === 0);
  await c2.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
