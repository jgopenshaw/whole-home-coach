// 0.34.0: the Admin tab (demo mode). Edit the Home Health checks, save, and the iPad uses them.
//  - console: Admin tab, sections, hide / reorder / reword / change who sees a check / rescore / add a check, save
//  - the saved checks reach the console's Home Health code at once (HH.MODS) and are stored for demo phones
//  - field app: the saved checks apply; "Comfort consultants" checks show on the sales track only, "Technicians"
//    checks on the technician track only; an added pass/fail check scores and writes its finding
//  - platform defaults (demo): values and phrases save; Settings points to Admin; question library and pricing open
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
async function open(url, size) {
  const ctx = await browser.newContext({ viewport: size });
  await ctx.route(/emqx|hivemq/, r => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.goto(url);
  await page.waitForTimeout(1200);
  return page;
}

// ---------- console ----------
const c = await open('http://localhost:8766/', { width: 1360, height: 900 });
await c.click('#tab-admin');
await c.waitForTimeout(600);
check('admin opens on Company details', (await c.textContent('#app')).includes('Company details for templates'));
await c.click('[data-act=admtab][data-v=checks]');
await c.waitForTimeout(300);
check('the Home Health checks tab', (await c.textContent('#app')).includes('Checks, in the order the iPad shows them'));
check('all seven sections listed', (await c.locator('[data-act=admsec]').count()) === 7);
check('demo: platform scope switch shown', (await c.locator('[data-act=admscope]').count()) === 2);
// hide the compressor RLA (a calculation uses it: the warning shows)
await c.click('[data-act=admsel][data-k=rla]');
await c.waitForTimeout(150);
check(
  'calculation warning on a check a calculation uses',
  (await c.textContent('#admEdit')).includes('A calculation uses this check')
);
await c.click('[data-act=admhide][data-k=rla]');
await c.waitForTimeout(150);
check('hidden check marked', (await c.textContent('.stitem[data-k=rla]')).includes('Hidden'));
// move the condenser age to the top
for (let i = 0; i < 3; i++) {
  await c.click('[data-act=admmove][data-k=age][data-d="-1"]').catch(() => {});
  await c.waitForTimeout(80);
}
check(
  'reordered: age first',
  (await c.locator('#admList .stitem').first().getAttribute('data-k')) === 'age',
  await c.locator('#admList .stitem').first().getAttribute('data-k')
);
// reword the system type; only comfort consultants see the refrigerant; rescore R-22
await c.click('[data-act=admsel][data-k=sysType]');
await c.fill('[data-adm="f.l"][data-k=sysType]', 'Equipment type');
await c.dispatchEvent('[data-adm="f.l"][data-k=sysType]', 'change');
await c.waitForTimeout(100);
await c.click('[data-act=admsel][data-k=refrig]');
await c.selectOption('[data-adm="f.roles"][data-k=refrig]', 'sales');
await c.waitForTimeout(100);
await c.fill('[data-adm="o.d"][data-k=refrig][data-v=r22]', '30');
await c.dispatchEvent('[data-adm="o.d"][data-k=refrig][data-v=r22]', 'change');
await c.waitForTimeout(100);
check('unsaved changes shown', await c.isVisible('#admDirty'));
// add a pass/fail check for everyone
await c.click('[data-act=admaddopen]');
await c.fill('#admNewL', 'Condensate drain clear');
await c.selectOption('#admNewT', 'pf');
await c.selectOption('#admNewR', 'both');
await c.click('[data-act=admaddsave]');
await c.waitForTimeout(150);
await c.fill('[data-adm="pf.t"]', 'Condensate drain blocked: water damage risk');
await c.dispatchEvent('[data-adm="pf.t"]', 'change');
await c.fill('[data-adm="pf.d"]', '15');
await c.dispatchEvent('[data-adm="pf.d"]', 'change');
await c.waitForTimeout(100);
// a number check for technicians with a scoring rule
await c.click('[data-act=admaddopen]');
await c.fill('#admNewL', 'Supply air temperature');
await c.selectOption('#admNewT', 'num');
await c.selectOption('#admNewR', 'tech');
await c.click('[data-act=admaddsave]');
await c.waitForTimeout(150);
await c.click('[data-act=admruleadd]');
await c.waitForTimeout(100);
await c.fill('[data-adm="r.v"]', '60');
await c.dispatchEvent('[data-adm="r.v"]', 'change');
await c.waitForTimeout(80);
await c.fill('[data-adm="r.t"]', 'Supply air {v}°F: not cooling enough');
await c.dispatchEvent('[data-adm="r.t"]', 'change');
await c.waitForTimeout(80);
await c.fill('[data-adm="sec.w"]', '40');
await c.dispatchEvent('[data-adm="sec.w"]', 'change');
await c.waitForTimeout(80);
await c.screenshot({ path: '/tmp/shots/admin-checks.png', fullPage: true });
await c.click('[data-act=admsave]');
await c.waitForTimeout(400);
check('saved message', (await c.textContent('#app')).includes('Saved on this computer'));
const saved = await c.evaluate(() => ({
  store: Services.store.get('whcoach_admin_company', null),
  mods: HH.MODS.hvac.fields.map(f => f.k + (f.m ? ':' + f.m : '')),
  w: HH.MODS.hvac.w,
  name: HH.MODS.hvac.fields.find(f => f.k === 'sysType').l,
  r22: HH.MODS.hvac.fields.find(f => f.k === 'refrig').o.find(o => o.v === 'r22').d,
  cached: JSON.parse(localStorage.getItem(HH.CKEY) || 'null'),
}));
check(
  'console uses the saved checks at once',
  !saved.mods.some(k => k.startsWith('rla')) &&
    saved.mods[0] === 'age' &&
    saved.w === 40 &&
    saved.name === 'Equipment type' &&
    saved.r22 === 30 &&
    saved.mods.includes('refrig:sales') &&
    saved.mods.some(k => /^c_[a-z0-9]+$/.test(k)) &&
    saved.mods.some(k => /^c_[a-z0-9]+:tech$/.test(k)),
  saved
);
check(
  'stored for demo phones',
  !!(saved.cached && saved.cached.doc && saved.cached.doc.sections.hvac.custom.length === 2),
  saved.cached
);
const doc = saved.cached.doc;
// discard works; reload keeps the saved checks
await c.fill('[data-adm="sec.name"]', 'Temporary');
await c.dispatchEvent('[data-adm="sec.name"]', 'change');
await c.waitForTimeout(80);
await c.click('[data-act=admdiscard]');
await c.waitForTimeout(150);
check('discard restores the saved draft', !(await c.textContent('#app')).includes('Temporary'));
// values and phrases at the platform level (demo)
await c.click('[data-act=admscope][data-v=platform]');
await c.click('[data-act=admtab][data-v=values]');
await c.waitForTimeout(300);
await c.fill('#admPlatPrin', 'Lead with care. Never pressure.');
await c.fill('#admPlatAvoid', 'Act now\nPrice good today only');
await c.click('[data-act=admppsave]');
await c.waitForTimeout(200);
check(
  'platform values and phrases saved (demo)',
  JSON.stringify(await c.evaluate(() => Services.store.get('whcoach_admin_pp', {}))) ===
    JSON.stringify({ principles: 'Lead with care. Never pressure.', avoid: ['Act now', 'Price good today only'] })
);
await c.click('[data-act=admscope][data-v=company]');
await c.waitForTimeout(200);
await c.click('[data-act=admtab][data-v=questions]');
await c.waitForTimeout(300);
check('question library opens in Admin', (await c.textContent('#app')).toLowerCase().includes('question library'));
await c.click('[data-act=admtab][data-v=bundles]');
await c.waitForTimeout(300);
await c.click('[data-act=buedit][data-id=wh]');
await c.fill('[data-bu="projects.2.amount"]', '3999');
await c.click('[data-act=busave]');
await c.waitForTimeout(300);
check('pricing edits in Admin', (await c.evaluate(() => Bundles.get().projects[2].amount)) === 3999);
check('still on Admin after a pricing edit', (await c.evaluate(() => V.view)) === 'admin');
await c.click('#tab-settings');
await c.waitForTimeout(300);
check('Settings points to Admin', (await c.textContent('#app')).includes('Moved to Admin'));

// ---------- field app (iPad) ----------
for (const track of ['sales', 'tech']) {
  const f = await open('http://localhost:8765/', { width: 820, height: 1180 });
  await f.evaluate(
    ([t, d]) => {
      localStorage.setItem('whcoach_role', JSON.stringify(t));
      localStorage.setItem('whcoach_hh_catalog', JSON.stringify({ doc: d, src: 'local' }));
    },
    [track, doc]
  );
  await f.reload();
  await f.waitForTimeout(1200);
  await f.click('[data-act=openjob] >> nth=0');
  await f.waitForSelector('[data-act=start]');
  await f.click('[data-act=start]');
  await f.waitForTimeout(500);
  const i = await f.evaluate(() => visibleSteps().findIndex(s => s.hh === 'hvac'));
  if (i < 0) {
    // the technician process has no cooling Home Health step unless a leader adds it: check what it would show
    const keys = await f.evaluate(() => HH.fieldsOf('hvac', { off: [] }).map(x => x.k)),
      temp = doc.sections.hvac.custom.find(x => x.t === 'num').k;
    check(
      track + ': technician check shows, comfort-consultant check does not, hidden check gone',
      !keys.includes('refrig') && keys.includes(temp) && !keys.includes('rla'),
      keys
    );
    await f.context().close();
    continue;
  }
  await f.evaluate(i => {
    F.idx = i;
    renderField();
  }, i);
  await f.waitForTimeout(250);
  const keys = await f.evaluate(() => HH.fieldsOf('hvac').map(x => x.k));
  const body = (await f.textContent('.ph-body')).replace(/\s+/g, ' ');
  const drain = doc.sections.hvac.custom.find(x => x.t === 'pf').k,
    temp = doc.sections.hvac.custom.find(x => x.t === 'num').k;
  check(track + ': reworded label shows', body.includes('Equipment type'), body.slice(0, 200));
  check(track + ': hidden check gone', !keys.includes('rla'), keys);
  check(track + ': added pass/fail check shows', keys.includes(drain) && body.includes('Condensate drain clear'), keys);
  if (track === 'sales')
    check(
      'sales: comfort-consultant check shows, technician check does not',
      keys.includes('refrig') && !keys.includes(temp),
      keys
    );
  else
    check(
      'tech: technician check shows, comfort-consultant check does not',
      !keys.includes('refrig') && keys.includes(temp),
      keys
    );
  // fail the drain: the finding and the points appear in the Home Score
  await f.click(`[data-hh=pick][data-k=${drain}][data-o=fail]`);
  await f.waitForTimeout(200);
  const sum = await f.evaluate(() => HH.summary());
  const cat = sum && sum.cats.find(x => /Cooling|Air|heating/i.test(x.n) && x.top);
  check(
    track + ': added check scores with its finding',
    !!(sum && sum.cats.some(x => x.top && x.top.includes('Condensate drain blocked'))),
    sum
  );
  await f.screenshot({ path: `/tmp/shots/admin-ipad-${track}.png`, fullPage: true });
  await f.context().close();
}
out.errors = errors;
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS:\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
