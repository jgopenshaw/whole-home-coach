// Upgrade 2: the phone's save queue never drops a visit.
//  - 45 updates survive 30 failed sends and an app restart, then arrive in a few batched requests.
//  - A hung request is cut off by the timeout and sent again.
//  - A refused row is set aside, does not block the rows behind it, shows under "Not saved", and Try again resends it.
//  - The old localStorage queue is moved into IndexedDB and sent.
// Waits are shortened for the test (backoff x0.02, timeout 400 ms); the logic is the same.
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
async function app(init) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 880 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    window.WHC_OUTBOX_FAST = 0.02;
    window.WHC_OUTBOX_TIMEOUT_MS = 400;
  });
  if (init) await ctx.addInitScript(init);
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
  return { ctx, page, errors };
}
async function signIn(page) {
  await page.goto(BASE);
  await page.waitForSelector('#siEmail');
  await page.waitForFunction(() => window.Backend && Backend.status().on && Backend.status().store !== 'memory', null, {
    timeout: 15000,
  });
  await page.fill('#siEmail', 'tech.a@x.com');
  for (let i = 0; i < 3 && !(await page.locator('#siCode').count()); i++) {
    await page.click('[data-act=sisend]');
    await page.waitForTimeout(800);
  }
  await page.waitForSelector('#siCode');
  await page.fill('#siCode', '123456');
  await page.click('[data-act=siverify]');
  await page.waitForSelector('[data-act=nvopen]');
}
// the phone's own health check-ins and reports (upgrade 6) share the queue; these checks count only this test's updates
const HEALTH = ['member_devices', 'client_errors'];
const okLog = page =>
  page.evaluate(h => JSON.parse(localStorage.getItem('fake_ok') || '[]').filter(x => !h.includes(x.table)), HEALTH);
const waitFor = async (page, fn, ms = 20000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await page.evaluate(fn)) return true;
    await page.waitForTimeout(100);
  }
  return false;
};

/* 1. 45 updates, 30 failed sends, an app restart, then batched sending */
{
  const { ctx, page, errors } = await app();
  await signIn(page);
  await page.evaluate(() => {
    localStorage.setItem('fake_ok', '[]');
    localStorage.setItem('fake_attempts', '0');
    localStorage.setItem('fake_fail', '30');
  });
  await page.evaluate(() => {
    for (let i = 1; i <= 15; i++)
      Backend.put(
        'interactions',
        [{ id: 'v-1', client_ref: 'v-1', status: 'in_progress', summary: 'update ' + i }],
        'tenant_id,client_ref'
      );
    for (let i = 1; i <= 30; i++)
      Backend.put(
        'checklist_results',
        [{ interaction_id: 'v-1', item_id: 'c' + i, value: i }],
        'interaction_id,item_id'
      );
  });
  // 45 updates, plus at most one health check-in (the newest replaces older ones)
  check(
    '45 updates waiting',
    await waitFor(page, () => Backend.status().waiting >= 45 && Backend.status().waiting <= 46),
    await page.evaluate(() => Backend.status().waiting)
  );
  // let about half of the 30 failures happen, then restart the app
  await waitFor(page, () => +localStorage.getItem('fake_fail') <= 15);
  await page.evaluate(() => Backend.whenStored());
  const before = await page.evaluate(() => ({
    waiting: Backend.status().waiting,
    fail: +localStorage.getItem('fake_fail'),
    store: Backend.status().store,
  }));
  check('queue kept in IndexedDB', before.store === 'idb', before);
  await page.reload();
  await page.waitForSelector('[data-act=nvopen]');
  const afterRestart = await page.evaluate(() => Backend.status().waiting);
  check('updates survive the restart', before.waiting >= 45 && afterRestart >= before.waiting && afterRestart <= 46, {
    before,
    afterRestart,
  });
  check(
    'everything arrives once signal returns',
    await waitFor(page, () => Backend.status().waiting === 0 && +localStorage.getItem('fake_fail') === 0, 30000),
    await page.evaluate(() => Backend.status())
  );
  const log = await okLog(page),
    attempts = await page.evaluate(() => +localStorage.getItem('fake_attempts'));
  const inter = log.filter(x => x.table === 'interactions'),
    chk = log.filter(x => x.table === 'checklist_results');
  out.requests = { failed: 30, landed: log.length, attempts, rows: log.map(x => x.table + ':' + x.n) };
  check(
    'sent in a few batched requests',
    log.length <= 3,
    log.map(x => x.table + ':' + x.n)
  );
  check(
    'newest copy wins per conflict key',
    inter.flatMap(x => x.rows).length === 1 && inter[0].rows[0].summary === 'update 15',
    inter.map(x => x.rows.map(r => r.summary))
  );
  check(
    'all 30 checklist rows arrived',
    new Set(chk.flatMap(x => x.rows).map(r => r.item_id)).size === 30,
    chk.map(x => x.n)
  );
  check('nothing set aside', await page.evaluate(() => Backend.notSaved().length === 0));

  /* 2. a hung request is cut off and sent again */
  await page.evaluate(() => {
    localStorage.setItem('fake_ok', '[]');
    localStorage.setItem('fake_hang', '1');
    Backend.put('step_events', [{ id: 's-1', interaction_id: 'v-1', event: 'enter' }], 'id');
  });
  check(
    'hung request times out and is resent',
    await waitFor(
      page,
      () =>
        JSON.parse(localStorage.getItem('fake_ok') || '[]').some(x => x.table === 'step_events') &&
        Backend.status().waiting === 0,
      10000
    ),
    await page.evaluate(() => Backend.status())
  );

  /* 3. a refused row is set aside, the rows behind it still go, Try again resends it */
  await page.evaluate(() => {
    localStorage.setItem('fake_ok', '[]');
    localStorage.setItem('fake_refuse', '1');
    Backend.put('scores', [{ id: 'sc-bad', interaction_id: 'v-1', total: 999, __bad: true }], 'id');
    Backend.put('scores', [{ id: 'sc-good', interaction_id: 'v-1', total: 80 }], 'id');
    Backend.put('notes', [{ id: 'n-1', interaction_id: 'v-1', body: 'after the bad row' }], 'id');
  });
  await waitFor(page, () => Backend.status().waiting === 0, 10000);
  const landed = (await okLog(page)).flatMap(x => x.rows.map(r => r.id));
  check(
    'refused row set aside',
    await page.evaluate(() => Backend.notSaved().length === 1),
    await page.evaluate(() => Backend.notSaved())
  );
  check(
    'rows behind it still saved',
    landed.includes('sc-good') && landed.includes('n-1') && !landed.includes('sc-bad'),
    landed
  );
  await page.evaluate(() => setView('settings'));
  await page.waitForSelector('#notSaved');
  const ns = await page.textContent('#notSaved');
  check(
    'Settings shows it under Not saved',
    /Not saved \(1\)/.test(ns) && /check constraint/.test(ns),
    ns.slice(0, 200)
  );
  await page.locator('#notSaved').screenshot({ path: '/tmp/shots/u2-not-saved.png' });
  await page.evaluate(() => localStorage.removeItem('fake_refuse'));
  await page.click('[data-act=retrysave]');
  check(
    'Try again resends it',
    await waitFor(
      page,
      () =>
        Backend.notSaved().length === 0 &&
        JSON.parse(localStorage.getItem('fake_ok')).some(x => x.rows.some(r => r.id === 'sc-bad')),
      10000
    )
  );
  await page.waitForTimeout(300);
  check('Not saved list cleared', (await page.locator('#notSaved').count()) === 0);

  /* 4. an answered server error (parent row missing) is retried, then set aside after 20 */
  await page.evaluate(() => {
    window.__fk = 0;
    const sb = Backend.db();
    const orig = sb.from;
    sb.from = t => {
      const o = orig(t);
      if (t !== 'options') return o;
      const up = o.upsert;
      o.upsert = async () => {
        window.__fk++;
        return { data: null, error: { message: 'insert violates foreign key', code: '23503' }, status: 409 };
      };
      return o;
    };
    Backend.put('options', [{ id: 'o-1', interaction_id: 'missing' }], 'id');
    Backend.put('notes', [{ id: 'n-2', interaction_id: 'v-1' }], 'id');
  });
  check(
    'answered error set aside after 20 tries',
    await waitFor(page, () => window.__fk >= 20 && Backend.notSaved().some(x => /options/.test(x.what)), 30000),
    await page.evaluate(() => ({ tries: window.__fk, ns: Backend.notSaved() }))
  );
  check(
    'the row behind it then saved',
    await waitFor(
      page,
      () => JSON.parse(localStorage.getItem('fake_ok')).some(x => x.rows.some(r => r.id === 'n-2')),
      10000
    )
  );
  out.errors1 = errors;
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}

/* 5. the old localStorage queue is moved into IndexedDB and sent */
{
  const { ctx, page, errors } = await app();
  await signIn(page);
  await page.evaluate(() => {
    localStorage.setItem('fake_ok', '[]');
    localStorage.setItem(
      'whcoach_outbox_v1',
      JSON.stringify([
        { k: 'up', t: 'notes', r: [{ id: 'old-1', body: 'from the old queue' }], c: 'id', ign: false, key: null, n: 3 },
      ])
    );
  });
  await page.reload();
  await page.waitForSelector('[data-act=nvopen]');
  check(
    'old queue migrated and sent',
    await waitFor(
      page,
      () => JSON.parse(localStorage.getItem('fake_ok') || '[]').some(x => x.rows.some(r => r.id === 'old-1')),
      10000
    )
  );
  check(
    'old localStorage queue removed',
    await page.evaluate(() => localStorage.getItem('whcoach_outbox_v1') === null)
  );
  /* 6. phone storage full: shown in Settings, update kept in memory and still sent */
  await page.evaluate(() => {
    localStorage.setItem('fake_ok', '[]');
    window.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    localStorage.setItem('fake_fail', '12');
    Backend.put('notes', [{ id: 'full-1', body: 'while storage is full' }], 'id');
    setView('settings');
  });
  check(
    'storage-full reported',
    await waitFor(page, () => Backend.status().storageFull, 5000),
    await page.evaluate(() => Backend.status())
  );
  await page.waitForTimeout(200);
  const ss = await page.textContent('#saveState');
  check('Settings shows storage full', /storage is full/i.test(ss), ss.slice(0, 200));
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = window.__put;
  });
  check(
    'update still sent from memory',
    await waitFor(
      page,
      () => JSON.parse(localStorage.getItem('fake_ok') || '[]').some(x => x.rows.some(r => r.id === 'full-1')),
      20000
    )
  );
  check(
    'warning clears once nothing is at risk',
    await waitFor(page, () => !Backend.status().storageFull && Backend.status().waiting === 0, 5000),
    await page.evaluate(() => Backend.status())
  );
  out.errors2 = errors;
  if (errors.length) fails.push('page errors: ' + errors.join(' | '));
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
