// Demo mode: each device makes its own live-link code, so strangers' demo phones and consoles can't reach it.
//  - no code is shared in the app's settings; a fresh phone and a fresh console get different codes
//  - a device keeps its code across reloads
//  - pairing: typing the console's code on the phone gives both the same code
//  - both Settings screens say how to pair
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 300);
  if (!ok) fails.push(name);
};
const open = async url => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.g/, r => r.abort());
  await p.goto(url);
  await p.waitForTimeout(800);
  return { ctx, p, errors };
};
const codeOf = p => p.evaluate(() => Relay.normalize(Relay.code()));

const a = await open(FIELD),
  b = await open(FIELD),
  c = await open(CON);
const ca = await codeOf(a.p),
  cb = await codeOf(b.p),
  cc = await codeOf(c.p);
check(
  'no live-link code is shared in the settings',
  (await a.p.evaluate(() => CONFIG.POD_CODE)) === '' && (await c.p.evaluate(() => CONFIG.POD_CODE)) === ''
);
check(
  'each device makes its own 12-character code',
  [ca, cb, cc].every(x => /^[A-Z0-9]{12}$/.test(x)) && new Set([ca, cb, cc]).size === 3,
  [ca, cb, cc]
);
await a.p.reload();
await a.p.waitForTimeout(600);
check('a device keeps its code after a reload', (await codeOf(a.p)) === ca);

// pair the phone with the console from the phone's Settings
await a.p.evaluate(() => setView('settings'));
await a.p.waitForSelector('#podCode');
check(
  'phone Settings says how to pair a demo',
  /type the code shown in the console's Settings here/.test(await a.p.textContent('#demoPair'))
);
await a.p.fill('#podCode', await c.p.evaluate(() => Relay.code()));
await a.p.click('[data-act=savecode]');
await a.p.waitForTimeout(300);
check('typing the console code pairs the phone with it', (await codeOf(a.p)) === cc);
await c.p.evaluate(() => {
  V.view = 'settings';
  renderSettings();
});
await c.p.waitForSelector('#demoPair');
check(
  'console Settings says how to pair a demo phone',
  /type this code in its Settings/.test(await c.p.textContent('#demoPair'))
);
check('no page errors', !a.errors.length && !b.errors.length && !c.errors.length, [
  ...a.errors,
  ...b.errors,
  ...c.errors,
]);
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL DEMO CODE CHECKS PASSED');
