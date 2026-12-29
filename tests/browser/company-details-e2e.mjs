// Expert in the Room, PR 2: company details for templates.
//  - console (demo): Admin opens on Company details; the count and "Fill this in" tags; typing, adding a proof point,
//    marking a partner and saving (this computer); the saved details come back after a reload
//  - console (signed in): a manager saves through set_company_profile and sees what the team asked for;
//    a pod leader can read but not edit
//  - field (demo): {{...}} in step text shows the company's value, or an amber "Fill this in" marker, never the raw
//    {{...}}; tapping a marker explains it; "Remind my manager" records the ask
//  - field (signed in): the company's own details only, never the sample company's; the ask goes to ask_company_detail
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 600);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 600));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g|supabase\.co\/realtime/, r => r.abort());
const signedIn = async (page, fake) => {
  await page.route('**/js/vendor/supabase.js', r => r.fulfill({ contentType: 'application/javascript', body: fake }));
  await page.route('**/js/config.js', async r => {
    const res = await r.fetch();
    let b = await res.text();
    b = b
      .replace("SUPABASE_URL: ''", "SUPABASE_URL: 'https://fake.supabase.co'")
      .replace("SUPABASE_ANON_KEY: ''", "SUPABASE_ANON_KEY: 'anon'");
    r.fulfill({ response: res, body: b });
  });
  await page.route('https://fake.supabase.co/**', r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  );
};
const STEP_TEXT =
  'A little about us: {{company_story_facts}} Most homes like yours come in around {{price_range_typical}}, with a range from {{price_range_low}} to {{price_range_high}}. {{unknown_detail}}';

/* ---------- 1. console, demo ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('console: ' + e));
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(900);
  await p.click('#tab-admin');
  await p.waitForTimeout(400);
  const t = await p.textContent('#app');
  check(
    'demo console: Admin opens on Company details with the count',
    /Company details for templates/.test(t) && /10 of 13/.test(t) && /3 to fill in/.test(t),
    t.slice(0, 400)
  );
  check('demo console: the three empty details are tagged', (await p.locator('.co-wrap .pill.warn').count()) === 4);
  await p.screenshot({ path: '/tmp/shots/company-details.png', fullPage: true });
  await p.fill('[data-co=price_range_typical]', '$12,500');
  await p.fill('#coadd-proof_points', 'NATE-certified techs');
  await p.click('[data-act=coadd][data-k=proof_points]');
  await p.click('[data-act=copartner][data-k=lead_sources][data-i="1"]');
  await p.click('[data-act=cosave]');
  await p.waitForTimeout(200);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('whcoach_company_profile_demo') || 'null'));
  check(
    'demo console: saving keeps the typed detail, the new proof point and the partner mark',
    saved &&
      saved.price_range_typical === '$12,500' &&
      saved.proof_points.includes('NATE-certified techs') &&
      saved.lead_sources[1].name === 'Referral' &&
      saved.lead_sources[1].partner === true &&
      /Saved on this computer/.test(await p.textContent('#coMsg')),
    saved
  );
  await p.reload();
  await p.waitForTimeout(900);
  await p.click('#tab-admin');
  await p.waitForTimeout(300);
  check(
    'demo console: the saved details come back after a reload',
    /11 of 13/.test(await p.textContent('#app')) && (await p.inputValue('[data-co=price_range_typical]')) === '$12,500'
  );
  await ctx.close();
}

/* ---------- 2. console, signed in ---------- */
for (const role of ['manager', 'lead']) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('console ' + role + ': ' + e));
  await block(p);
  await signedIn(p, fakeCon);
  await p.addInitScript(role => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', role);
    window.__rows = {
      tenants: [{ id: 't1', name: 'Pilot Co', states: ['AZ'], company_profile: { company_name: 'Pilot Co' } }],
    };
    window.__rpc = {
      set_company_profile: async a => ({ data: Object.assign({}, a.p_profile, { updated_at: 'now' }), error: null }),
      company_detail_asks: async () => ({ data: [{ key: 'price_range_typical', n: 3 }], error: null }),
    };
  }, role);
  await p.goto(CON);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn);
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    V.view = 'admin';
    ADM.tab = 'company';
    ADM.scope = 'company';
    renderAdmin();
  });
  await p.waitForTimeout(300);
  const t = await p.textContent('#app');
  check(
    role + ': only the company’s own details, nothing from the sample company',
    /1 of 13/.test(t) && !/Demo Home Services|Family owned since 1998/.test(t),
    t.slice(0, 300)
  );
  check(role + ': sees what the team asked for', /Asked for by your team · 3/.test(t));
  if (role === 'manager') {
    await p.fill('[data-co=office_call_label]', 'check with my manager');
    await p.click('[data-act=cotrade][data-t=plumbing]');
    await p.click('[data-act=cotrade][data-t=hvac]');
    await p.fill('[data-co=table_close_pct]', '2.5');
    await p.selectOption('[data-co=table_close_approver]', 'lead');
    await p.click('[data-act=cosave]');
    await p.waitForTimeout(200);
    const call = await p.evaluate(() => window.__sb.calls.filter(c => c[0] === 'set_company_profile').pop());
    check(
      'manager: saving calls set_company_profile with every detail',
      call &&
        call[1].p_profile.office_call_label === 'check with my manager' &&
        call[1].p_profile.company_name === 'Pilot Co' &&
        Object.keys(call[1].p_profile).length === 15 &&
        call[1].p_profile.trades_offered.join() === 'hvac,plumbing' &&
        call[1].p_profile.table_close_pct === 2.5 &&
        call[1].p_profile.table_close_approver === 'lead' &&
        /Saved/.test(await p.textContent('#coMsg')),
      call
    );
  } else {
    check(
      'pod leader: can read the details but not edit them',
      (await p.locator('[data-co=company_name]').isDisabled()) && (await p.locator('[data-act=cosave]').count()) === 0
    );
  }
  await ctx.close();
}

/* ---------- 3. field, demo ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('field: ' + e));
  await block(p);
  await p.goto(FIELD);
  await p.evaluate(() => localStorage.setItem('whcoach_role', '"sales"'));
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('[data-act=openjob] >> nth=0');
  await p.waitForTimeout(400);
  await p.click('[data-act=start]');
  await p.waitForTimeout(400);
  await p.evaluate(txt => {
    curStep().goal = txt;
    renderField();
  }, STEP_TEXT);
  const goal = await p.textContent('.goal');
  check(
    'field demo: filled details show their value, empty ones a marker, never the raw {{...}}',
    /Family owned since 1998/.test(goal) &&
      /\$9,000/.test(goal) &&
      /Fill this in: typical price/.test(goal) &&
      /Fill this in: high price/.test(goal) &&
      /Fill this in: unknown detail/.test(goal) &&
      !/\{\{|\}\}/.test(goal),
    goal
  );
  await p.click('.goal [data-act=fillin][data-k=price_range_typical]');
  await p.waitForTimeout(200);
  const card = await p.textContent('.fillcard');
  check(
    'field demo: tapping a marker says where the detail comes from',
    /Your company hasn’t filled this in yet/.test(card) &&
      /“Typical price” comes from Admin › Company details/.test(card),
    card
  );
  await p.screenshot({ path: '/tmp/shots/company-fillin.png' });
  await p.click('[data-act=fillinremind]');
  await p.waitForTimeout(300);
  const asks = await p.evaluate(() => JSON.parse(localStorage.getItem('whcoach_company_profile_demo_asks') || '{}'));
  check(
    'field demo: "Remind my manager" records the ask and closes the card',
    asks.price_range_typical === 1 && (await p.locator('.fillcard').count()) === 0,
    asks
  );
  const xss = await p.evaluate(() => CompanyProfile.html('<img src=x onerror=alert(1)> {{company_name}}'));
  check('field demo: step text is escaped', !/<img/.test(xss) && /&lt;img/.test(xss), xss);
  await ctx.close();
}

/* ---------- 4. field, signed in ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('field signed in: ' + e));
  await block(p);
  await signedIn(p, fakeField);
  await p.addInitScript(() => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't', user: { id: 'u' } }));
    window.__rpc = { ask_company_detail: async () => ({ data: true, error: null }) };
  });
  await p.goto(FIELD);
  await p.waitForFunction(() => window.Backend && Backend.status().signedIn, null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(600);
  const r = await p.evaluate(txt => {
    const me = Backend.me();
    if (!me || !me.tenant) return { signedIn: false };
    const empty = CompanyProfile.html(txt);
    me.tenant.company_profile = { company_name: 'Pilot Co', price_range_low: '$8,000' };
    return {
      signedIn: true,
      empty,
      own: CompanyProfile.plain('{{company_name}} from {{price_range_low}} to {{price_range_high}}'),
    };
  }, STEP_TEXT);
  check(
    'field signed in: nothing from the sample company, only the company’s own details',
    r.signedIn &&
      !/Family owned since 1998|\$9,000/.test(r.empty) &&
      /Fill this in: company story/.test(r.empty) &&
      r.own === 'Pilot Co from $8,000 to [fill in: high price]',
    r
  );
  const sent = await p.evaluate(async () => {
    await CompanyProfile.remind('price_range_high');
    return window.__sb.calls.filter(c => c[1] === 'ask_company_detail').pop();
  });
  check('field signed in: the ask goes to ask_company_detail', sent && sent[2].p_key === 'price_range_high', sent);
  await ctx.close();
}

await browser.close();
check('no page errors', errors.length === 0, errors);
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILS\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL COMPANY DETAILS CHECKS PASSED');
