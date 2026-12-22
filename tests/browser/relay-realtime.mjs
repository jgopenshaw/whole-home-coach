// Upgrade 10: the live link still works when both public MQTT relays are unreachable: Supabase Realtime carries
// the same encrypted messages, on a private channel for the signed-in person's company.
// Two pages (a phone and a console) share a fake Realtime built on BroadcastChannel; the relays are blocked.
//  - signed in: Realtime path up; channel is private and named whlive:<company id>:<hash>
//  - a visit snapshot (compressed) and a guaranteed leader message both arrive over Realtime, with the "got it" ack
//  - what travels over Realtime is sealed (no readable text)
//  - signed out (no company): no Realtime path, nothing joined
//  - signing in after the link started adds the Realtime path
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const ctx = await browser.newContext();
await ctx.route(/emqx|hivemq|vendor\/mqtt\.min\.js/, r => r.abort()); // relays down / blocked
const errors = [],
  fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
const fakeBackend = tenant => {
  localStorage.setItem('whcoach_pod_code', JSON.stringify('TEST-CODE-1234'));
  window.__joined = [];
  window.__wire = [];
  window.__me = tenant ? { id: 'm1', tenant_id: tenant } : null;
  window.Backend = {
    on: true,
    me: () => window.__me,
    db: () => ({
      channel(name, opts) {
        window.__joined.push({ name, private: !!(opts && opts.config && opts.config.private) });
        const bc = new BroadcastChannel(name);
        let cb = null;
        const ch = {
          on(_t, _f, f) {
            cb = f;
            return ch;
          },
          subscribe(s) {
            bc.onmessage = e => cb && cb({ payload: e.data });
            setTimeout(() => s('SUBSCRIBED'), 50);
            return ch;
          },
          send(m) {
            window.__wire.push(m.payload.b);
            bc.postMessage(m.payload);
            return Promise.resolve('ok');
          },
          _bc: bc,
        };
        return ch;
      },
      removeChannel(ch) {
        ch._bc.close();
        return Promise.resolve();
      },
    }),
  };
};
async function open(tenant) {
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(base + 'manifest.webmanifest');
  await p.setContent('<html><body>relay test</body></html>');
  await p.evaluate(fakeBackend, tenant);
  await p.addScriptTag({ url: base + 'js/relay.js' });
  await p.evaluate(() =>
    Relay.start(s => {
      window.__st = s;
    })
  );
  return p;
}
const CO = '11111111-0000-0000-0000-000000000001';
const phone = await open(CO),
  consoleP = await open(CO);
await phone.waitForTimeout(400);
const paths = await phone.evaluate(() => Relay.paths());
check('Realtime path up with the relays blocked', paths.realtime && paths.relays === 0, paths);
const joined = await phone.evaluate(() => window.__joined);
check(
  'channel is private and named for the company',
  joined.length === 1 && joined[0].private && joined[0].name.startsWith('whlive:' + CO + ':'),
  joined
);
check(
  'channel name does not contain the pod code',
  !/TEST|CODE|1234/.test((joined[0] && joined[0].name) || ''),
  joined
);
await consoleP.evaluate(() => {
  window.__got = [];
  Relay.on('tech/+/state', (m, t) => __got.push([t, m.step]));
});
await phone.evaluate(() => {
  window.__inbox = [];
  Relay.on('tech/alex/inbox', m => __inbox.push(m.text));
});
await phone.evaluate(() =>
  Relay.send(
    'tech/alex/state',
    { step: 'Outdoor unit', tx: 'homeowner says the upstairs never cools '.repeat(80) },
    true,
    { zip: true }
  )
);
await consoleP.waitForTimeout(400);
const got = await consoleP.evaluate(() => __got);
check('visit snapshot arrives over Realtime', got.length === 1 && got[0][1] === 'Outdoor unit', got);
const wire = await phone.evaluate(() => window.__wire.map(b => atob(b)).join(''));
check('what travels is sealed (no readable text)', wire.length > 0 && !/Outdoor unit|homeowner|upstairs/.test(wire));
const sentNow = await consoleP.evaluate(() =>
  Relay.sendReliable('tech/alex/inbox', { type: 'msg', text: 'Check the capacitor again' })
);
await consoleP.waitForTimeout(600);
const inbox = await phone.evaluate(() => __inbox),
  pendingAfter = await consoleP.evaluate(() => Relay.pending().length);
check(
  'guaranteed leader message delivered once, with the ack',
  sentNow && inbox.join() === 'Check the capacitor again' && pendingAfter === 0,
  { sentNow, inbox, pendingAfter }
);

// signed out: no Realtime path; signing in later adds it
const out1 = await open(null);
await out1.waitForTimeout(400);
check(
  'signed out: no Realtime path, nothing joined',
  !(await out1.evaluate(() => Relay.paths().realtime)) && (await out1.evaluate(() => window.__joined.length)) === 0
);
await out1.evaluate(co => {
  window.__me = { id: 'm2', tenant_id: co };
}, CO);
await out1.waitForTimeout(5800);
check(
  'signing in adds the Realtime path',
  await out1.evaluate(() => Relay.paths().realtime),
  await out1.evaluate(() => window.__joined)
);
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
