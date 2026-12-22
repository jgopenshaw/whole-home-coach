// Live link on a weak signal: phone -> console snapshots stay current, and leader messages
// always arrive exactly once. See docs/CONNECTIVITY.md. Needs, on this machine:
//   a MQTT-over-WebSocket broker on ws://localhost:8883, for example (npm i aedes websocket-stream):
//     const aedes = require('aedes')(), http = require('http'), ws = require('websocket-stream');
//     const srv = http.createServer(); ws.createServer({ server: srv }, aedes.handle); srv.listen(8883);
//   the field app served on :8765 and the leader console on :8766 (http-server -s -c-1).
// Usage: [UP=bytesPerSec] [LAT=ms] node live-link-weak-signal.mjs [older relay.js, run on the phone, to compare]
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync } from 'node:fs';
const override = process.argv[2] ? readFileSync(process.argv[2], 'utf8') : null;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors = [];
async function open(url, size, ovr) {
  const ctx = await browser.newContext({ viewport: size });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(url + ' ' + String(e)));
  await page.route(/huggingface|jsdelivr/, r => r.abort());
  await page.route('**/js/relay.js', async r => {
    let b = ovr || (await (await r.fetch()).text());
    b = b.replace(/const BROKERS = \[[^\]]*\]/, "const BROKERS = ['ws://localhost:8883']");
    r.fulfill({ contentType: 'application/javascript', body: b });
  });
  await page.goto(url);
  return page;
}
const con = await open('http://localhost:8766/', { width: 1360, height: 900 });
const ph = await open('http://localhost:8765/', { width: 420, height: 860 }, override); // an old relay.js runs on the phone only, for comparison
await ph.waitForTimeout(1500);
await ph.click('[data-act=openjob] >> nth=0');
await ph.waitForSelector('[data-act=start]');
await ph.click('[data-act=start]');
await con.click('#tab-monitor');
await con.waitForFunction(() => Object.keys(REMOTE).length > 0, null, { timeout: 15000 });
const out = { old: !!override };
const id = await con.evaluate(() => Object.keys(REMOTE)[0]);
out.zip = await ph.evaluate(() => !!LIVE.zip);

// heavy talk: a 160-character line every 600 ms for 40 s, on a slow uplink (100 kbit/s, 400 ms latency)
const cdp = await ph.context().newCDPSession(ph);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: +(process.env.LAT || 400),
  downloadThroughput: 60000,
  uploadThroughput: +(process.env.UP || 12500),
});
await ph.evaluate(() => {
  let n = 0;
  window._n = 0;
  window._talk = setInterval(() => {
    F.tx.push({
      at: clock(),
      sp: n % 2 ? 'H' : 'T',
      text:
        'Line ' +
        n++ +
        ': ' +
        'we have had trouble with the upstairs bedroom never cooling down in the summer and the bill keeps going up. '.slice(
          0,
          140
        ),
      ms: n * 600,
    });
    window._n = n;
    window._sentAt = window._sentAt || {};
    window._sentAt[n - 1] = Date.now();
  }, 600);
});
const lags = [];
for (let i = 0; i < 40; i++) {
  await ph.waitForTimeout(1000);
  const newest = await ph.evaluate(() => window._n - 1);
  const shown = await con.evaluate(id => {
    const tx = (REMOTE[id] && REMOTE[id].s.tx) || [];
    const l = [...tx].reverse().find(x => /^Line /.test(x.text || ''));
    return l ? +l.text.match(/^Line (\d+)/)[1] : -1;
  }, id);
  lags.push(newest - shown);
}
await ph.evaluate(() => clearInterval(window._talk));
out.slowNetSeen = await ph.evaluate(() => ({
  et: navigator.connection && navigator.connection.effectiveType,
  slow: slowNet(),
}));
out.snapshotBytes = await ph.evaluate(async () => {
  const s = JSON.stringify(LIVE.snapshot());
  const z = Relay.canZip
    ? await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    : null;
  return { json: s.length, gzip: z && z.byteLength };
});
// lines behind = how many phrases the console is behind the phone (each ~0.6 s of talk)
out.linesBehind = {
  avgLast20: +(lags.slice(-20).reduce((a, b) => a + b, 0) / 20).toFixed(1),
  max: Math.max(...lags),
  last: lags[lags.length - 1],
};
await cdp.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: 0,
  downloadThroughput: -1,
  uploadThroughput: -1,
});

if (!override) {
  // dead spot: the phone loses the link, the leader sends a message, the phone comes back
  await ph.evaluate(() => Relay.stop());
  await con.evaluate(id => rsend(id, { type: 'msg', text: 'Ask about the upstairs bedroom' }, 'Sent'), id);
  await con.waitForTimeout(6500);
  await con.evaluate(() => renderMonitor());
  out.pendingWhileDown = await con.evaluate(id => waitingFor(id).length, id);
  await con.click(`[data-id="r:${id}"], .tcard >> nth=0`).catch(() => {});
  await con.waitForTimeout(300);
  await con.screenshot({ path: '/tmp/shots/l1-waiting.png' });
  out.netbarWhileDown = await ph.evaluate(async () => {
    await new Promise(r => setTimeout(r, 9000));
    renderField();
    return NET.state();
  });
  await ph.screenshot({ path: '/tmp/shots/l2-phone-weak.png' });
  await ph.evaluate(() => LIVE.start());
  await ph.waitForFunction(() => F.coach.some(m => m.text === 'Ask about the upstairs bedroom'), null, {
    timeout: 15000,
  });
  await con.waitForTimeout(5000);
  out.pendingAfter = await con.evaluate(id => Relay.pending('tech/' + id + '/inbox').length, id);
  out.deliveredOnce = await ph.evaluate(() => F.coach.filter(m => m.text === 'Ask about the upstairs bedroom').length);
  out.netbarAfter = await ph.evaluate(() => NET.state().level);
  out.rememberedOnPhone = await ph.evaluate(
    () => JSON.parse(localStorage.getItem('whcoach_relay_seen') || '[]').length
  );
  out.offlineBanner = await ph.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    renderField();
    const s = NET.state();
    return s.level;
  });
  await ph.screenshot({ path: '/tmp/shots/l3-phone-offline.png' });
}
out.errors = errors;
console.log(JSON.stringify(out, null, 1));
if (!override) {
  const fails = [];
  const ok = (name, c) => {
    if (!c) fails.push(name);
  };
  ok('console reads compressed snapshots', out.zip && out.snapshotBytes.gzip < out.snapshotBytes.json / 4);
  ok('console stays close behind on a slow line (max 6 lines)', out.linesBehind.max <= 6);
  ok('message waits on the console while the phone is out of reach', out.pendingWhileDown === 1);
  ok('phone shows Weak signal while the link is down', out.netbarWhileDown.level === 'weak');
  ok('message delivered exactly once when the phone is back', out.deliveredOnce === 1 && out.pendingAfter === 0);
  ok('phone remembers it applied the message (no repeat after a restart)', out.rememberedOnPhone >= 1);
  ok('banner gone on a good connection', out.netbarAfter === '');
  ok('No signal banner when offline', out.offlineBanner === 'off');
  ok('no page errors', !errors.length);
  console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
}
await browser.close();
