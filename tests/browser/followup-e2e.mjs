// Upgrade 15: post-call summary and follow-up draft.
//  - phone (signed in): finishing the visit asks the server for the summary; "On the way" until it arrives,
//    checking every 15 seconds; then the summary (safety first) and an editable draft with Text it / Email it / Copy;
//    how it went out and the edited words are recorded; never a sample on a real account
//  - phone (demo): a sample marked "Sample", nothing sent anywhere
//  - console: "Summary and follow-up" card on the visit, "Write it again" asks the server; says plainly when AI is off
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
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 600);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 600));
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
const SUMMARY = {
  headline: 'Weak run capacitor and a slow drain; thinking over the repair',
  cares_about: [{ topic: 'Comfort', detail: 'Upstairs too hot', quote: 'upstairs is the main thing' }],
  findings: [
    { item: 'CO reading', detail: '35 ppm at the furnace', urgency: 'safety' },
    { item: 'Run capacitor', detail: '3.9 µF against 5 rated', urgency: 'now' },
  ],
  options_shown: [{ name: 'Repair and protect', price_text: 'Quote on site', chosen: true }],
  decision: 'Wants to talk it over at home.',
  next_step: { what: 'Call to answer questions', who: 'Tech A', when: 'Thursday 5:30 PM' },
  safety_flags: ['CO at 35 ppm: furnace left off'],
  transcript_source: 'server_final',
};
const DRAFT = {
  purpose: 'followup',
  status: 'draft',
  text: 'Hi, it is Tech A. Thanks for having me out today. I will call Thursday at 5:30.',
  email_subject: 'Your visit today',
  email_body: 'Hi,\n\nThanks for having me out today.\n\nTech A',
};

// ---------- phone, signed in ----------
const ctx = await browser.newContext({
  viewport: { width: 420, height: 900 },
  serviceWorkers: 'block',
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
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
await page.click('[data-act=nvopen]');
await page.fill('#nvJob', 'J-6020');
await page.click('[data-act=nvtype] >> text=Tune-up');
await page.click('[data-act=nvstart]');
await page.waitForSelector('#consentState');
await page.fill('#consentNames', 'Pat');
await page.click('[data-act=consent2][data-o=yes]');
await page.click('[data-act=start]');
await page.waitForTimeout(400);
const cok = page.locator('[data-act=consentok]');
if (await cok.count()) await cok.click();
await page.evaluate(() => {
  F.data.f_outcome = 'Follow-up scheduled';
  F.data.f_fu = 'Thu 5:30 PM';
  F.screen = 'sync';
  setView('visit');
});
await page.waitForSelector('[data-act=finishcopy]');
check('before finishing: no follow-up card yet', !(await page.locator('#fuWaiting, #fuDraft').count()));
await page.click('[data-act=finishcopy]');
await page.waitForTimeout(2500);
const iid = await page.evaluate(() => F.iid);
const asked = (await page.evaluate(() => window.__sb.calls)).find(
  c => c[0] === 'fn' && c[1] === 'followup' && c[2].action === 'summarize'
);
check(
  'finishing asks the server for the summary',
  asked && asked[2].action === 'summarize' && asked[2].interaction_id === iid,
  asked
);
const scoreRows = (await page.evaluate(() => JSON.parse(localStorage.getItem('fake_ok') || '[]')))
  .filter(x => x.table === 'scores')
  .flatMap(x => x.rows);
check(
  'the phone saves the compliance score on a technician visit too (review queue, checklist completion)',
  scoreRows.some(r => r.scorecard === 'compliance' && r.items && r.items.req > 0 && r.interaction_id === iid),
  scoreRows.map(r => r.scorecard)
);
check(
  '"On the way" while it is written, no sample on a real account',
  (await page.locator('#fuWaiting').count()) === 1 &&
    /On the way/.test(await page.textContent('#fuWaiting')) &&
    !(await page.locator('text=Sample').count())
);
check('it checks every 15 seconds', await page.evaluate(() => FU.POLL_MS === 15000 && !!(FU.state[F.iid] || {}).timer));
await page.evaluate(
  ([s, d]) => {
    window.__rows = {
      insights: [
        { id: 1, kind: 'summary', payload: s },
        { id: 2, kind: 'communication', payload: d },
      ],
    };
  },
  [SUMMARY, DRAFT]
);
await page.waitForSelector('#fuDraft', { timeout: 20000 });
const sm = await page.textContent('#fuSummary');
check(
  'the summary arrives on the next check: headline, safety flag, safety finding first',
  /Weak run capacitor/.test(sm) &&
    /Safety:\s*CO at 35 ppm/.test(sm) &&
    sm.indexOf('CO reading') < sm.indexOf('Run capacitor') &&
    /Quote on site/.test(sm),
  sm.slice(0, 300)
);
check(
  'the draft is editable, with Text it, Email it and Copy (Email it on the email card)',
  (await page.locator('#fuDraft textarea').count()) === 1 &&
    (await page.locator('#fuDraft [data-act=futext], #fuDraft [data-act=fucopy]').count()) === 2 &&
    (await page.locator('#fuEmail [data-act=fuemail]').count()) === 1
);
await page.locator('#fuDraft').screenshot({ path: '/tmp/shots/u15-draft.png' });
await page.evaluate(() => {
  window.__opened = [];
  FU.opener = u => window.__opened.push(u);
  window.__rpc = { mark_followup_sent: async a => ({ data: { status: 'sent', channel: a.p_channel }, error: null }) };
});
await page.fill(
  '#fuDraft textarea',
  'Hi, it is Tech A. Thanks for having me out today. I will call Thursday at 5:30. The capacitor part is in stock.'
);
await page.click('#fuDraft [data-act=futext]');
await page.waitForTimeout(500);
const opened = await page.evaluate(() => window.__opened);
check(
  'Text it opens the messages app with the edited words',
  opened[0] &&
    opened[0].startsWith('sms:') &&
    decodeURIComponent(opened[0]).includes('The capacitor part is in stock.'),
  opened
);
const mark = (await page.evaluate(() => window.__sb.calls)).filter(
  c => c[0] === 'rpc' && c[1] === 'mark_followup_sent'
);
check(
  'how it went out and the edited words are recorded',
  mark[0] && mark[0][2].p_interaction === iid && mark[0][2].p_channel === 'text' && /in stock/.test(mark[0][2].p_text),
  mark
);
check(
  'the card says it was sent, and that it was edited',
  /Sent by text \(edited\)/.test(await page.textContent('#fuDraft')) &&
    /Sent/.test(await page.textContent('#fuDraft .q-label'))
);
await page.fill('#fuDraft textarea', DRAFT.text);
await page.click('#fuEmail [data-act=fuemail]');
await page.waitForTimeout(400);
const em = (await page.evaluate(() => window.__opened))[1] || '';
check(
  'Email it opens mail with the subject and the email version',
  em.startsWith('mailto:') &&
    decodeURIComponent(em).includes('subject=Your visit today') &&
    decodeURIComponent(em).includes('Thanks for having me out today.\n\nTech A'),
  em
);
await page.click('#fuDraft [data-act=fucopy]');
await page.waitForTimeout(400);
check(
  'Copy puts the words on the clipboard and is recorded',
  (await page.evaluate(() => navigator.clipboard.readText())) === DRAFT.text &&
    (await page.evaluate(() => window.__sb.calls)).some(
      c => c[0] === 'rpc' && c[1] === 'mark_followup_sent' && c[2].p_channel === 'copied'
    )
);
// without the Claude key on the server, the card switches itself off quietly
await page.evaluate(() => {
  window.__rows = {};
  window.__fn = {
    followup: async b => ({
      data: b.action === 'health' ? { ok: true, ai: 'off' } : { ok: true, status: 'off' },
      error: null,
    }),
  };
  F = freshVisit(F.job);
  F.iid = Backend.uuid();
  F.screen = 'sync';
  F.sync = { done: 1, copied: true };
  setView('visit');
});
await page.waitForTimeout(1500);
check(
  'without the Claude key: no follow-up card, no "On the way"',
  !(await page.locator('#fuWaiting, #fuDraft').count()) && (await page.locator('#jobNotes').count()) === 1
);
check('signed in: no page errors', !errors.length, errors);
await ctx.close();

// ---------- phone, demo ----------
{
  const c = await browser.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: 'block' });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await block(p);
  const net = [];
  p.on('request', r => {
    if (!/localhost|127\.0\.0\.1|^data:|^blob:/.test(r.url())) net.push(r.url());
  });
  await p.goto(FIELD);
  await p.waitForTimeout(1200);
  await p.evaluate(() => {
    F = freshVisit(JOBS[0]);
    F.data.f_outcome = 'Follow-up scheduled';
    F.data.f_fu = 'Thu 5:30 PM';
    F.screen = 'sync';
    F.sync = { done: 99 };
    setView('visit');
  });
  await p.waitForTimeout(400);
  const t = await p.textContent('#phone');
  check(
    'demo: a sample summary and draft, marked "Sample"',
    (await p.locator('#fuDraft').count()) === 1 &&
      /Sample/.test(await p.textContent('#fuDraft .q-label')) &&
      /Sample/.test(await p.textContent('#fuSummary .q-label')),
    t.slice(0, 200)
  );
  await p.evaluate(() => {
    window.__opened = [];
    FU.opener = u => window.__opened.push(u);
  });
  await p.click('#fuDraft [data-act=futext]');
  await p.waitForTimeout(300);
  check('demo: nothing sent to a server', !net.some(u => /supabase|functions/.test(u)), net);
  check('demo: no errors', !e.length, e);
  await c.close();
}

// ---------- console ----------
{
  const c = await browser.newContext({ viewport: { width: 1360, height: 950 } });
  const p = await c.newPage();
  const e = [];
  p.on('pageerror', x => e.push(String(x)));
  await p.addInitScript(() => localStorage.setItem('fake_session', JSON.stringify({ access_token: 't' })));
  await p.addInitScript(
    ([s, d]) => {
      const bundle = () => ({
        interaction: { id: 'i1', started_at: '2026-12-12T15:00:00Z', track: 'tech', status: 'completed' },
        employee: { id: 'm-t', name: 'Tech A' },
        field_data: { job: { home: 'Job 6020' } },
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
        insights: window.__noSummary
          ? []
          : [
              { kind: 'summary', source: 'ai', payload: s },
              {
                kind: 'communication',
                source: 'ai',
                payload: Object.assign({}, d, {
                  status: 'sent',
                  channel: 'text',
                  edited: true,
                  sent_text: 'Hi, it is Tech A. See you Thursday.',
                }),
              },
            ],
      });
      window.__rpc = { interaction_bundle: async () => ({ data: bundle(), error: null }) };
    },
    [SUMMARY, DRAFT]
  );
  await signedIn(p, fakeCon);
  await p.route(/emqx|hivemq|fonts\.g/, r => r.abort());
  await p.goto(CON);
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    V.view = 'visits';
    openVisit('i1');
  });
  await p.waitForSelector('#sumCard', { timeout: 8000 });
  const card = await p.textContent('#sumCard');
  check(
    'console: Summary and follow-up card on the visit',
    /Weak run capacitor/.test(card) &&
      /Safety:\s*CO at 35 ppm/.test(card) &&
      /Upstairs too hot/.test(card) &&
      /Call to answer questions · Tech A · Thursday 5:30 PM/.test(card),
    card.slice(0, 300)
  );
  check(
    'console: the follow-up as sent, with how and that it was edited',
    /Sent by text, edited/.test(card) && /See you Thursday/.test(card)
  );
  await p.locator('#sumCard').screenshot({ path: '/tmp/shots/u15-console.png' });
  await p.evaluate(() => {
    window.__fn = { followup: async () => ({ data: { ok: true, status: 'off' }, error: null }) };
  });
  await p.click('#sumCard [data-act=recsum]');
  await p.waitForTimeout(500);
  const call = (await p.evaluate(() => window.__sb.calls)).find(x => x[0] === 'fn' && x[1] === 'followup');
  check(
    'console: Write it again asks the server for this visit',
    call && call[2].action === 'summarize' && call[2].interaction_id === 'i1' && call[2].force === true,
    call
  );
  check(
    'console: says plainly when AI summaries are off',
    /AI summaries are off: the Claude key is not set/.test(await p.textContent('#sumCard'))
  );
  await p.evaluate(() => {
    window.__noSummary = true;
    openVisit('i1');
  });
  await p.waitForSelector('#sumCard');
  check('console: no summary yet offers "Write it now"', /Write it now/.test(await p.textContent('#sumCard')));
  check('console: no errors', !e.length, e);
  await c.close();
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
