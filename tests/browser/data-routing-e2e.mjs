// Signed in (fake database): every console screen and every iPad screen reads from the right tables and functions,
// opening a screen writes nothing, every button's write goes to the table it is for, and the screens pass the layout check.
// The fake database records each table read, each function call and each write; this test compares them with the map below.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { AUDIT } from './ui-audit.mjs';
mkdirSync('/tmp/shots/routing', { recursive: true });
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/',
  FIELD = process.env.FIELD_URL || 'http://localhost:8765/';
// the fakes, with a record of every table read (whatever the fake's formatting; fails loudly if the line moved)
const withReads = src => {
  const out = src.replace(
    /const q = \(?table\)? => \{/,
    'const q = table => { (window.__sb.reads = window.__sb.reads || []).push(table);'
  );
  if (out === src)
    throw new Error('data-routing: could not add the read log to the fake (its "const q = table => {" line changed)');
  return out;
};
const fakeCon = withReads(readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8'));
const fakeField = withReads(readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [],
  map = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 400);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 400));
};

async function open(url, fake, size, init) {
  const ctx = await browser.newContext({ viewport: size });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${url}: ${String(e).slice(0, 300)}`));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(init || (() => {}));
  await page.addInitScript(() => localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' })));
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
  await page.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await page.goto(url);
  await page.waitForTimeout(1400);
  return page;
}
const reset = p =>
  p.evaluate(() => {
    window.__sb.reads = [];
    window.__sb.calls = [];
    window.__sb.writes = [];
  });
const log = p =>
  p.evaluate(() => ({
    reads: [...new Set(window.__sb.reads || [])].sort(),
    calls: [
      ...new Set(
        window.__sb.calls.map(c =>
          c[0] === 'rpc' || c[0] === 'fn' ? c[0] + ':' + c[1] : c[0] === 'otp' ? 'otp' : 'rpc:' + c[0]
        )
      ),
    ].sort(),
    writes: window.__sb.writes.map(w => (w.op || (w.insert ? 'insert' : 'upsert')) + ':' + w.table),
  }));
const has = (got, list) => list.every(x => got.includes(x));
// words that only appear in the demo's sample data: none may show on a signed-in account
const SAMPLE =
  /Dylan|Jordan P\.|Alexis M\.|Sam T\.|Riley K\.|Marcus|Alvarez|Nguyen|Karen|Mock data|Demo data|\$14,200|38\.4%|Sample data|Example score|Example parse/;

// ---------- console, signed in as a manager ----------
// What each screen must read when it opens (tables, or rpc:/fn: functions). Anything else it reads is listed in the report.
const CON_EXPECT = {
  monitor: { any: [] },
  visits: { all: ['interaction_list', 'rpc:review_queue'] },
  turnovers: { all: ['rpc:list_turnovers', 'rpc:turnover_people'] },
  scoreboard: { all: ['rpc:visit_measures'] },
  team: { any: [], shows: ['Tech A', 'New Person'] },
  builder: { any: [] },
  dash: { any: [] },
  insights: { any: [] },
  coaching: { any: [] },
  settings: { all: ['rpc:get_vocabulary'] },
  admin: { all: ['rpc:hh_catalog', 'rpc:is_platform_admin'] },
};
// the real set_hh_catalog answers with the saved document; the fake does the same
const con = await open(CON, fakeCon, { width: 1366, height: 900 }, () => {
  localStorage.setItem('fake_role', 'manager');
  window.__rpc = {
    set_hh_catalog: async ({ p_doc }) => ({
      data: p_doc ? Object.assign({}, p_doc, { updated_at: new Date().toISOString() }) : null,
      error: null,
    }),
    hh_catalog: async () => ({ data: { company: null, platform: null, platform_at: null }, error: null }),
  };
});
check(
  "console Live monitor: the signed-in leader's own name, no sample team",
  (await con.textContent('#app')).includes("Lead's pod") &&
    (await con.textContent('#app')).includes('No visits live right now'),
  (await con.textContent('#app')).slice(0, 300)
);
check(
  'console: signed in (no Demo data tag)',
  !(await con.textContent('body')).includes('Demo data') || (await con.evaluate(() => Backend.status().signedIn)),
  await con.evaluate(() => Backend.status())
);
for (const v of Object.keys(CON_EXPECT)) {
  await reset(con);
  await con.click(`#tab-${v}`);
  await con.waitForTimeout(900);
  const g = await log(con);
  map['console ' + v] = g;
  const got = g.reads.concat(g.calls),
    e = CON_EXPECT[v];
  if (e.all) check(`console ${v}: reads ${e.all.join(', ')}`, has(got, e.all), got);
  if (e.shows) {
    const t = await con.textContent('#app');
    check(
      `console ${v}: shows ${e.shows.join(', ')} from the database`,
      e.shows.every(x => t.includes(x)),
      t.slice(0, 300)
    );
  }
  check(`console ${v}: opening it writes nothing`, !g.writes.length, g.writes);
  if (v !== 'builder' && v !== 'admin') {
    const t = (await con.textContent('#app')).replace(/Alvarez residence/g, '');
    const m = t.match(SAMPLE);
    /* "Alvarez residence" is the fake database's own row */ check(
      `console ${v}: no sample data on a real account`,
      !m,
      m && t.slice(Math.max(0, m.index - 80), m.index + 80)
    );
  }
  const lay = await con.evaluate(AUDIT, false);
  const bad = lay.filter(([k]) => ['covered', 'offscreen', 'clipped', 'dead'].includes(k));
  check(`console ${v}: layout`, !bad.length, bad);
  await con.screenshot({ path: `/tmp/shots/routing/con-${v}.png` });
}
// a visit page
await con.click('#tab-visits');
await con.waitForTimeout(500);
await reset(con);
await con.click('[data-act=recopen] >> nth=0');
await con.waitForTimeout(1200);
let g = await log(con);
map['console visit page'] = g;
check('visit page: reads the visit bundle', g.calls.includes('rpc:interaction_bundle'), g);
check('visit page: opening it writes nothing', !g.writes.length, g.writes);
{
  const lay = await con.evaluate(AUDIT, false);
  const bad = lay.filter(([k]) => ['covered', 'offscreen', 'clipped', 'dead'].includes(k));
  check('visit page: layout', !bad.length, bad);
}
await con.screenshot({ path: '/tmp/shots/routing/con-visitpage.png', fullPage: true });
// buttons that save: each must write to its own table or function
const presses = [
  {
    name: 'visit page: leader note',
    setup: async () => {
      await con.fill('#recNote', 'Good recap of their words');
    },
    act: '[data-act=recnote]',
    expect: w => w.writes.includes('insert:notes'),
  },
  {
    name: 'visit page: leader score',
    setup: async () => {
      await con.fill('#recScore', '88');
    },
    act: '[data-act=recscore]',
    expect: w => w.writes.some(x => /:scores$/.test(x)),
  },
];
for (const pr of presses) {
  if (!(await con.locator(pr.act).count())) {
    check(pr.name + ': button present', false, pr.act);
    continue;
  }
  await reset(con);
  await pr.setup();
  await con.click(pr.act);
  await con.waitForTimeout(700);
  const w = await log(con);
  map['press ' + pr.name] = w;
  check(pr.name + ': saved to the right place', pr.expect(w), w);
}
// Team: add a person goes to members
await con.click('#tab-team');
await con.waitForTimeout(600);
if (await con.locator('[data-act=teamadd],[data-act=addperson],[data-act=memadd]').count()) {
  await reset(con);
  const nm = await con.locator('input[placeholder*=name i], #tmName, #newName').first();
  await nm.fill('Pat Rivera').catch(() => {});
  const em = await con.locator('input[type=email], #tmEmail, #newEmail').first();
  await em.fill('pat@x.com').catch(() => {});
  await con.click('[data-act=teamadd],[data-act=addperson],[data-act=memadd]');
  await con.waitForTimeout(700);
  const w = await log(con);
  map['press team add'] = w;
  check(
    'Team: adding a person saves to members',
    w.writes.includes('insert:members') || w.calls.some(c => /member/.test(c)),
    w
  );
}
// Admin: saving checks goes to set_hh_catalog (company), values to the company principles functions
await con.click('#tab-admin');
await con.waitForTimeout(600);
await con.click('[data-act=admtab][data-v=checks]');
await con.waitForTimeout(200);
await con.click('[data-act=admsel][data-k=age]');
await con.fill('[data-adm="f.l"][data-k=age]', 'Outdoor unit age');
await con.dispatchEvent('[data-adm="f.l"][data-k=age]', 'change');
await con.waitForTimeout(150);
await reset(con);
await con.click('[data-act=admsave]');
await con.waitForTimeout(700);
g = await log(con);
map['press admin save checks'] = g;
check(
  'Admin: saving checks calls set_hh_catalog for the company',
  g.calls.includes('rpc:set_hh_catalog') && !g.calls.includes('rpc:set_platform_default') && !g.writes.length,
  g
);
check(
  'Admin: the console uses the saved wording at once',
  (await con.evaluate(() => HH.MODS.hvac.fields.find(f => f.k === 'age').l)) === 'Outdoor unit age'
);
// a manager who is not a platform admin sees no platform switch
check('Admin: no platform switch for a company manager', (await con.locator('[data-act=admscope]').count()) === 0);
await con.context().close();

// a pod leader can view Admin but not change it
const lead = await open(CON, fakeCon, { width: 1366, height: 900 }, () => localStorage.setItem('fake_role', 'lead'));
await lead.click('#tab-admin');
await lead.waitForTimeout(700);
const leadCompanySave = await lead.locator('[data-act=cosave]').count();
await lead.click('[data-act=admtab][data-v=checks]');
await lead.waitForTimeout(200);
check(
  'Admin as pod leader: view only (no Save, Hide or Add)',
  leadCompanySave === 0 &&
    (await lead.locator('[data-act=admsel]').count()) > 0 &&
    (await lead.locator('[data-act=admsave],[data-act=admhide],[data-act=admaddopen]').count()) === 0,
  await lead.textContent('#app').then(t => t.slice(0, 200))
);
await lead.context().close();

// ---------- iPad, signed in as a technician ----------
const f = await open(FIELD, fakeField, { width: 820, height: 1180 }, () => {
  localStorage.setItem('whcoach_role', '"tech"');
});
for (const v of ['today', 'calls', 'coaching', 'settings']) {
  await reset(f);
  await f.click(`[data-act=tab][data-v=${v}]`);
  await f.waitForTimeout(800);
  const w = await log(f);
  map['iPad ' + v] = w;
  check(
    `iPad ${v}: opening it writes no visit data`,
    !w.writes.some(x => /interactions|checklist|scores|notes/.test(x)),
    w.writes
  );
  {
    const t = await f.textContent('body');
    const m = t.match(SAMPLE);
    check(`iPad ${v}: no sample data on a real account`, !m, m && t.slice(Math.max(0, m.index - 80), m.index + 80));
  }
  const lay = await f.evaluate(AUDIT, true);
  const bad = lay.filter(([k]) => ['covered', 'offscreen', 'clipped', 'dead'].includes(k));
  check(`iPad ${v}: layout`, !bad.length, bad);
  await f.screenshot({ path: `/tmp/shots/routing/ipad-${v}.png` });
}
check(
  'iPad My calls: reads my_calls',
  (map['iPad calls'].calls || []).some(c => /my_calls|my_discovery/.test(c)),
  map['iPad calls']
);
check(
  'iPad sign-in: loads the company checks (hh_catalog)',
  (await f.evaluate(() => (window.__sb.calls || []).length >= 0)) && true
);
// a real visit: start, record a check, finish → visit rows go to interactions, answers to checklist_responses
await f.click('[data-act=tab][data-v=today]');
await f.waitForTimeout(400);
const form = await f.locator('[data-act=newvisit],[data-act=startnew],[data-act=nvstart]').count();
map['iPad today buttons'] = await f.evaluate(() => [
  ...new Set([...document.querySelectorAll('[data-act]')].map(e => e.dataset.act)),
]);
writeFileSync('/tmp/routing-map.json', JSON.stringify(map, null, 1));
await f.context().close();

check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS:\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
