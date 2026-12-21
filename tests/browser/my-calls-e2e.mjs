// Upgrade 17: My calls tab and 7-day commitments.
//  - phone (signed in): "[Leader] sees the same scores and notes you see here."; this week's commitment and week stats;
//    30 days of visits with score, headline, done well / to work on, the leader's notes, "Reviewed", follow-up sent or not;
//    tap for the summary and follow-up, and an unsent follow-up can still go out; the live-link commitment shows too, newer wins
//  - phone (demo): 3 sample visits, each marked "Sample"
//  - console: a leader sets the commitment from a visit page; a tech's console shows no commitment card
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const fakeField = readFileSync(new URL('./fake-supabase.js', import.meta.url), 'utf8');
const fakeCon = readFileSync(new URL('./fake-supabase-console.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 500);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 500));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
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
const V1 = '0a1b2c3d-1111-4222-8333-444455556666',
  V2 = '0a1b2c3d-2222-4333-8444-555566667777';
const DATA = {
  visits: [
    {
      id: V1,
      track: 'tech',
      started_at: new Date(Date.now() - 20 * 3600e3).toISOString(),
      job: '48213',
      outcome: 'Follow-up scheduled',
      status: 'completed',
      score: 74,
      strengths: ['Showed the capacitor reading next to the rating'],
      improvements: ['Duct static pressure not recorded'],
      headline: 'Weak run capacitor; thinking it over',
      followup: 'draft',
      leader_notes: [],
      reviewed: false,
      compliance: { req: 10, done: 9 },
    },
    {
      id: V2,
      track: 'sales',
      started_at: new Date(Date.now() - 50 * 3600e3).toISOString(),
      job: '48190',
      outcome: 'Sold today',
      status: 'completed',
      score: 91,
      strengths: [],
      improvements: [],
      items: [
        { name: 'Discovery', pts: 28, max: 30 },
        { name: 'Closing', pts: 10, max: 20 },
      ],
      headline: 'Chose Repair and protect with the plan',
      followup: 'sent',
      leader_notes: [{ text: 'Great job tying the options to the upstairs.', by: 'Rosa Diaz' }],
      reviewed: true,
      compliance: { req: 12, done: 12 },
    },
  ],
  commitment: {
    text: 'Ask "how long do you plan to stay?" on every call',
    focus: 'Discovery',
    by: 'Rosa Diaz',
    starts_at: new Date(Date.now() - 2 * 864e5).toISOString(),
    ends_at: new Date(Date.now() + 5 * 864e5).toISOString(),
  },
  week: { visits: 2, avg_score: 83, required: 22, done: 21 },
};

// ---------- phone, signed in ----------
const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript(d => {
  window.__rpc = {
    my_calls: async () => ({ data: d, error: null }),
    mark_followup_sent: async a => ({ data: { status: 'sent', channel: a.p_channel }, error: null }),
  };
}, DATA);
await signedIn(page, fakeField);
await block(page);
await page.goto(FIELD);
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
check('a My calls tab', (await page.locator('#tabbar [data-v=calls]').count()) === 1);
await page.click('#tabbar [data-v=calls]');
await page.waitForSelector('.mc-call', { timeout: 6000 });
const t = await page.textContent('#app');
check(
  'says the leader sees the same',
  /Rosa sees the same scores and notes you see here\./.test(t),
  (t.match(/Your last 30 days\.[^.]*\./) || [''])[0]
);
check(
  "this week's commitment and week stats",
  /This week's commitment · with Rosa/.test(t) &&
    /how long do you plan to stay/.test(t) &&
    /Focus: Discovery/.test(t) &&
    /2\s*visits this week/.test(t) &&
    /83\s*average score/.test(t) &&
    /95%\s*required items done/.test(t)
);
check(
  'each visit: score, headline, done well, to work on',
  /74\/100/.test(t) &&
    /Weak run capacitor/.test(t) &&
    /Done well\s*Showed the capacitor reading/.test(t) &&
    /To work on\s*Duct static pressure not recorded/.test(t)
);
check(
  'sales visit without stated strengths: strongest and weakest area',
  /Strongest area: Discovery/.test(t) && /Work on: Closing/.test(t)
);
check(
  "the leader's notes, Reviewed, follow-up sent or not",
  /Great job tying the options/.test(t) &&
    /Reviewed/.test(await page.textContent(`[data-mc="${V2}"]`)) &&
    /Follow-up sent/.test(await page.textContent(`[data-mc="${V2}"]`)) &&
    /Follow-up not sent/.test(await page.textContent(`[data-mc="${V1}"]`))
);
check('no "Sample" on a real account', !/Sample/.test(t));
await page.screenshot({ path: '/tmp/shots/u17-mycalls.png', fullPage: true });
// tap for details: the summary and the unsent follow-up, which can still go out
await page.evaluate(() => {
  window.__rows = {
    insights: [
      {
        id: 1,
        kind: 'summary',
        payload: {
          headline: 'Weak run capacitor; thinking it over',
          findings: [{ item: 'Run capacitor', detail: '3.9 µF', urgency: 'now' }],
          safety_flags: [],
          cares_about: [],
          options_shown: [],
          transcript_source: 'server_final',
        },
      },
      {
        id: 2,
        kind: 'communication',
        payload: {
          status: 'draft',
          text: 'Hi, it is Tech A. Thanks for having me out.',
          email_subject: 'Your visit',
          email_body: 'Hi',
        },
      },
    ],
  };
  FU.opener = () => {};
});
await page.click(`[data-mc="${V1}"] [data-act=mcopen]`);
await page.waitForSelector(`[data-mc="${V1}"] #fuDraft`, { timeout: 6000 });
check(
  'tap a visit: its summary and follow-up',
  /Run capacitor/.test(await page.textContent(`[data-mc="${V1}"] .mc-more`))
);
await page.click(`[data-mc="${V1}"] [data-act=futext]`);
await page.waitForTimeout(500);
const mark = (await page.evaluate(() => window.__sb.calls)).find(c => c[0] === 'rpc' && c[1] === 'mark_followup_sent');
check(
  'an unsent follow-up can still go out from My calls',
  mark && mark[2].p_interaction === V1 && mark[2].p_channel === 'text',
  mark
);
check('…and the visit then shows "Follow-up sent"', /Follow-up sent/.test(await page.textContent(`[data-mc="${V1}"]`)));
// the live-link commitment shows too; newer wins
await page.evaluate(() => {
  Services.store.set('whcoach_commit', {
    type: 'commit',
    text: 'Show the reading next to the rating on every failed check',
    focus: 'Evidence',
    by: 'Rosa',
    at: Date.now(),
  });
  renderCalls();
});
check(
  'a newer commitment from the live link wins',
  /Show the reading next to the rating/.test(await page.textContent('#mcCommit')) &&
    /Focus: Evidence/.test(await page.textContent('#mcCommit'))
);
await page.evaluate(() => {
  Services.store.set('whcoach_commit', { type: 'commit', text: 'An old one', at: Date.now() - 10 * 864e5 });
  renderCalls();
});
check(
  'an older live-link commitment does not replace the newer one',
  /how long do you plan to stay/.test(await page.textContent('#mcCommit'))
);
check('signed in: no page errors', !errors.length, errors);
await ctx.close();

// ---------- phone, demo ----------
{
  const c = await browser.newContext({ viewport: { width: 820, height: 1100 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await block(p);
  await p.goto(FIELD + '#calls');
  await p.waitForSelector('.mc-call', { timeout: 6000 });
  const n = await p.locator('.mc-call').count(),
    s = await p.locator('.mc-call .pill.plain', { hasText: 'Sample' }).count();
  check('demo: 3 visits, each marked "Sample"', n === 3 && s === 3, [n, s]);
  check('demo: no errors', !e.length, e);
  await c.close();
}

// ---------- console ----------
for (const role of ['lead', 'tech']) {
  const c = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await p.addInitScript(role => {
    localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' }));
    localStorage.setItem('fake_role', role);
    window.__rpc = {
      interaction_bundle: async () => ({
        data: {
          interaction: { id: 'i1', started_at: new Date().toISOString(), track: 'tech', status: 'completed' },
          employee: { id: 'm-tech-a', name: 'Jordan Ellis' },
          field_data: { job: { home: 'Job 48213' } },
          recordings: [],
          transcript: [],
          consent: [],
          steps: [],
          checklist: [],
          coach: [],
          notes: [],
          options: [],
          priorities: [],
          scores: [],
          insights: [],
        },
        error: null,
      }),
    };
  }, role);
  await signedIn(p, fakeCon);
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(CON);
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    V.view = 'visits';
    openVisit('i1');
  });
  await p.waitForTimeout(800);
  if (role === 'lead') {
    await p.waitForSelector('#commitCard', { timeout: 6000 });
    await p.fill('#recCommit', 'Record static pressure on every visit');
    await p.fill('#recFocus', 'Process');
    await p.click('[data-act=reccommit]');
    await p.waitForTimeout(400);
    const w = (await p.evaluate(() => window.__sb.writes)).find(x => x.table === 'commitments');
    check(
      'console: the leader sets the commitment from the visit page',
      w &&
        w.row.member_id === 'm-tech-a' &&
        w.row.interaction_id === 'i1' &&
        w.row.text === 'Record static pressure on every visit' &&
        w.row.focus === 'Process',
      w
    );
    check(
      'console: says where it shows',
      /It shows on their phone under My calls/.test(await p.textContent('#commitCard'))
    );
  } else check('console: a tech sees no commitment card', !(await p.locator('#commitCard').count()));
  check('console (' + role + '): no errors', !e.length, e);
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
