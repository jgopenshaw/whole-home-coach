// Upgrade 19: coach drafts with leader approval.
//  - console: when a tech is waiting, a "Coach draft" under "waiting on your answer", built from the step, what was heard
//    and the visit id from the phone's live state; the leader edits and sends (recorded as edited, with the edit ratio),
//    types their own (replaced), or dismisses; "Check before sending" when flagged; a 30-day stats line;
//    safety questions are never drafted; hidden without the Claude key; nothing in demo mode
//  - phone: the live state carries the visit id; the leader's message keeps the draft id in its coach event
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/',
  FIELD = process.env.FIELD_URL || 'http://localhost:8765/';
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const IID = '11111111-2222-4333-8444-555555555555';
const signedIn = async (page, fake) => {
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
};
async function consolePage(aiOff) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('console: ' + e));
  await page.addInitScript(off => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', 'lead');
    let n = 0;
    window.__rpc = {
      copilot_record: async a => ({ data: { ok: true, status: a.p_status } }),
      copilot_stats: async () => ({ data: { drafts: 7, sent: 4, edited: 2, replaced: 1, dismissed: 0 } }),
    };
    window.__fn = {
      copilot: async body =>
        off
          ? { data: { ok: true, status: 'off' } }
          : /gas/i.test(body.question)
            ? { data: { ok: true, status: 'safety' } }
            : {
                data: {
                  ok: true,
                  status: 'drafted',
                  id: 'd' + ++n,
                  draft: 'Hold the price. Lead with what Repair and protect fixes for them.',
                  topic: n === 2 ? 'process' : 'discount',
                  confidence: 82,
                  check_first: n === 2,
                  reason: n === 2 ? 'Check before sending: a promise or warranty.' : 'Your past answers on discounts',
                },
              },
    };
  }, aiOff);
  await signedIn(page, fakeCon);
  await page.route(/emqx|hivemq|supabase\.co\/realtime|fonts\.g/, r => r.abort());
  await page.goto(CON + '#monitor', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.Backend && Backend.status().signedIn);
  return page;
}
const phone = (page, q) =>
  page.evaluate(
    ([q, iid]) => {
      window.__sent = window.__sent || [];
      Relay.sendReliable = (topic, obj) => {
        window.__sent.push([topic, obj]);
        return Promise.resolve(true);
      };
      const t = Date.now();
      REMOTE.p1 = {
        seen: Date.now(),
        s: {
          v: 1,
          iid,
          tech: 'Jordan Ellis',
          job: { home: 'Job 48213', booked: 'Tune-up' },
          screen: 'step',
          t0: t - 600000,
          idx: 6,
          of: 9,
          stepLabel: 'Options and decision',
          steps: [],
          tx: [{ at: '10:01', sp: 'H', text: 'Can you do any better on price?' }],
          miss: [],
          proc: { track: 'tech' },
          coach: [{ from: 'me', text: q, t }],
          waiting: true,
          safety: false,
          signals: 0,
        },
      };
      V.view = 'monitor';
      V.mon = 'r:p1';
      renderMonitor();
    },
    [q, IID]
  );

const page = await consolePage(false);
await phone(page, 'They want 10% off Repair and protect. Can I do it?');
await page.waitForSelector('#cpText', { timeout: 6000 });
const body = (await page.evaluate(() => window.__sb.calls)).find(c => c[0] === 'fn' && c[1] === 'copilot')[2];
check(
  'a Coach draft under "waiting on your answer"',
  /Coach draft/.test(await page.textContent('.cp')) && /Needs your OK/.test(await page.textContent('.cp'))
);
check(
  'built from the question, the step, what was heard, and the visit id from the live state',
  body.action === 'draft' &&
    /10% off/.test(body.question) &&
    body.step === 'Options and decision' &&
    body.interaction_id === IID &&
    body.heard[0].from === 'customer',
  body
);
await page.waitForSelector('.cp-stats', { timeout: 4000 });
check(
  'a 30-day stats line',
  /Last 30 days: 7 drafts, 4 sent as written, 2 edited, 1 not used/.test(await page.textContent('.cp-stats'))
);
await page.locator('.cp').screenshot({ path: '/tmp/shots/u19-draft.png' });
await page.fill('#cpText', 'Hold the price. Lead with what Repair and protect fixes upstairs.');
await page.evaluate(() => renderMonitor());
const kept = await page.inputValue('#cpText');
check('an edit survives the next live update', kept.endsWith('upstairs.'));
await page.click('[data-act=cpsend]');
await page.waitForSelector('text=Your reply was sent.');
const sent = await page.evaluate(() => window.__sent.slice(-1)[0]);
const rec1 = (await page.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'copilot_record').slice(-1)[0][1];
check(
  'Send: the edited words go to the tech with the draft id',
  sent[0] === 'tech/p1/inbox' && sent[1].type === 'msg' && sent[1].cp === 'd1' && sent[1].text.endsWith('upstairs.'),
  sent
);
check(
  'recorded as edited, with how much changed',
  rec1.p_id === 'd1' && rec1.p_status === 'edited' && rec1.p_edit_ratio > 0 && rec1.p_edit_ratio < 0.5,
  rec1
);
await phone(page, 'Can I tell them the install is guaranteed Friday?');
await page.waitForSelector('#cpText');
check(
  '"Check before sending" when flagged',
  (await page.locator('.cp .pill', { hasText: 'Check before sending' }).count()) === 1
);
await page.fill('#monMsg', 'Check with the office first, I will text you.');
await page.click('[data-act=monmsg]');
const rec2 = (await page.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'copilot_record').slice(-1)[0][1];
check(
  'typing their own reply records the draft as replaced',
  rec2.p_id === 'd2' && rec2.p_status === 'replaced' && rec2.p_final.startsWith('Check with'),
  rec2
);
await phone(page, 'What should I say about the warranty length?');
await page.waitForSelector('#cpText');
await page.click('[data-act=cpdismiss]');
await page.waitForTimeout(300);
const rec3 = (await page.evaluate(() => window.__sb.calls)).filter(c => c[0] === 'copilot_record').slice(-1)[0][1];
check(
  'Dismiss is recorded',
  rec3.p_id === 'd3' && rec3.p_status === 'dismissed' && /Draft closed/.test(await page.textContent('.cp')),
  rec3
);
await phone(page, 'I smell gas by the furnace');
await page.waitForSelector('text=Coach does not draft these', { timeout: 4000 });
check('safety questions are never drafted', !(await page.locator('#cpText').count()));
// without the Claude key: hidden
const off = await consolePage(true);
await phone(off, 'They want 10% off. Can I do it?');
await off.waitForTimeout(800);
check(
  'without the Claude key: no draft box at all',
  !(await off.locator('.cp').count()) && /is waiting on your answer/.test(await off.textContent('#app'))
);
// demo console: no draft, no call
{
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push('demo: ' + e));
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(CON + '#monitor');
  await p.waitForTimeout(1000);
  await p.evaluate(() => {
    REMOTE.p1 = {
      seen: Date.now(),
      s: {
        v: 1,
        tech: 'Jordan Ellis',
        job: { home: 'Job 1' },
        screen: 'step',
        t0: Date.now(),
        idx: 1,
        of: 3,
        stepLabel: 'x',
        steps: [],
        tx: [],
        miss: [],
        coach: [{ from: 'me', text: 'Can I discount?', t: Date.now() }],
        waiting: true,
      },
    };
    V.view = 'monitor';
    V.mon = 'r:p1';
    renderMonitor();
  });
  await p.waitForTimeout(400);
  check('demo: no coach draft', !(await p.locator('.cp').count()));
  await c.close();
}
// phone: the live state carries the visit id; the leader's message keeps the draft id
{
  const c = await browser.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push('phone: ' + e));
  await signedIn(p, fakeField);
  await p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(FIELD);
  await p.waitForSelector('#siEmail');
  await p.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory');
  await p.fill('#siEmail', 'tech.a@x.com');
  for (let i = 0; i < 3 && !(await p.locator('#siCode').count()); i++) {
    await p.click('[data-act=sisend]');
    await p.waitForTimeout(800);
  }
  await p.fill('#siCode', '123456');
  await p.click('[data-act=siverify]');
  await p.waitForSelector('[data-act=nvopen]');
  await p.click('[data-act=nvopen]');
  await p.fill('#nvJob', 'J-7001');
  await p.click('[data-act=nvtype] >> text=Tune-up');
  await p.click('[data-act=nvstart]');
  await p.waitForSelector('#consentState');
  await p.fill('#consentNames', 'Pat');
  await p.click('[data-act=consent2][data-o=yes]');
  await p.click('[data-act=start]');
  await p.waitForTimeout(400);
  const cok = p.locator('[data-act=consentok]');
  if (await cok.count()) await cok.click();
  const snap = await p.evaluate(() => ({ iid: LIVE.snapshot().iid, F: F.iid }));
  check('phone: the live state carries the visit id', snap.iid && snap.iid === snap.F, snap);
  await p.evaluate(() => {
    localStorage.setItem('fake_ok', '[]');
    LIVE.inbox({ type: 'msg', text: 'Hold the price.', cp: 'draft-42' });
    VS.flush && VS.flush();
  });
  await p.waitForTimeout(2500);
  const ev = (await p.evaluate(() => JSON.parse(localStorage.getItem('fake_ok') || '[]')))
    .filter(x => x.table === 'coach_events')
    .flatMap(x => x.rows)
    .find(r => r.kind === 'leader_message');
  check(
    "phone: the leader's message keeps the draft id in its coach event",
    ev && ev.payload.copilot === 'draft-42' && ev.text === 'Hold the price.',
    ev
  );
  await c.close();
}
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
