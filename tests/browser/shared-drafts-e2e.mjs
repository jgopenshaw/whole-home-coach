// Expert in the Room, PR 6: builder drafts shared through the database (js/drafts.js), against an in-page fake of the
// three database functions with the same rules as the migration (rev, conflict, archive).
//  - demo and reps: this browser only, nothing sent, and the save line says so
//  - a manager: the first load saves every template; an edit saves a moment later from the rev it saw
//  - someone else saved in between: the prompt (escaped), and each choice: load theirs, keep both, keep mine
//  - loading: a newer draft replaces a template with no edits here; "changed by …" on the card; a deletion elsewhere
//    removes it here; deleting here archives it
//  - offline: the line says so and the edits stay; publishing moves the revision on without a false prompt
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 700);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());
const wait = ms => new Promise(r => setTimeout(r, ms));

const ctx = await browser.newContext({ viewport: { width: 1366, height: 1000 } });
const p = await ctx.newPage();
p.on('pageerror', e => errors.push('console: ' + e));
p.on('dialog', d => d.accept());
await block(p);
await p.goto(CON);
await p.waitForTimeout(900);
await p.click('#tab-builder');
await p.waitForTimeout(300);

// 1. demo
await p.fill('#tplName', 'Demo rename');
await wait(1500);
const demo = await p.evaluate(() => ({
  line: (document.getElementById('draftLine') || {}).textContent,
  on: DRAFTS.on(),
}));
check(
  'demo: saved on this computer only, nothing sent',
  demo.line === 'Demo: saved on this computer only.' && !demo.on,
  demo
);

// the fake database, and a signed-in person
await p.evaluate(() => {
  const S = (window.__srv = { rows: {}, calls: [], offline: false, me: { role: 'manager', full_name: 'Garrett O.' } });
  const clone = x => JSON.parse(JSON.stringify(x));
  const rpc = async (name, a) => {
    S.calls.push({ name, a: clone(a || {}) });
    if (S.offline) throw new TypeError('Failed to fetch');
    if (name === 'list_template_drafts')
      return {
        data: Object.values(S.rows).map(r => ({
          client_ref: r.id,
          name: r.name,
          track: r.track,
          draft: clone(r.draft),
          rev: r.rev,
          archived: r.archived,
          updated_at: r.at,
          by_name: r.by,
        })),
        error: null,
      };
    if (name === 'archive_template') {
      const r = S.rows[a.p_client_ref];
      if (!r) return { data: { status: 'missing' }, error: null };
      r.archived = true;
      r.rev++;
      r.by = S.me.full_name;
      return { data: { status: 'archived', rev: r.rev }, error: null };
    }
    if (name === 'save_template_draft') {
      const r = S.rows[a.p_client_ref];
      const at = new Date().toISOString();
      if (!r) {
        S.rows[a.p_client_ref] = {
          id: a.p_client_ref,
          name: a.p_name,
          track: a.p_track,
          draft: clone(a.p_draft),
          rev: 1,
          archived: false,
          at,
          by: S.me.full_name,
        };
        return { data: { status: 'saved', rev: 1, updated_at: at }, error: null };
      }
      if (!a.p_force && r.rev !== a.p_base_rev)
        return {
          data: {
            status: 'conflict',
            rev: r.rev,
            name: r.name,
            draft: clone(r.draft),
            archived: r.archived,
            updated_at: r.at,
            by: r.by,
          },
          error: null,
        };
      Object.assign(r, {
        name: a.p_name,
        track: a.p_track,
        draft: clone(a.p_draft),
        rev: r.rev + 1,
        archived: false,
        at,
        by: S.me.full_name,
      });
      return { data: { status: 'saved', rev: r.rev, updated_at: at }, error: null };
    }
    return { data: null, error: { message: 'unknown ' + name } };
  };
  const from = () => ({
    select: () => ({
      eq: (k, v) => ({ maybeSingle: async () => ({ data: S.rows[v] ? { rev: S.rows[v].rev } : null, error: null }) }),
    }),
  });
  Backend.on = true;
  Backend.status = () => ({ on: true, signedIn: true, me: S.me, online: true });
  Backend.db = () => ({ rpc, from });
  // someone else saves on another computer
  window.__other = (id, change, by) => {
    const r = S.rows[id];
    const d = clone(r.draft);
    change(d);
    Object.assign(r, { draft: d, name: d.name, rev: r.rev + 1, at: new Date().toISOString(), by: by || 'Dana R.' });
  };
});

// 2. a rep: still this browser only
const rep = await p.evaluate(async () => {
  __srv.me = { role: 'sales', full_name: 'Rep R.' };
  ACT.tedit({ dataset: { id: EXPERT_ID } });
  await DRAFTS.pull(true);
  B.name = 'Rep edit';
  bsave();
  await new Promise(r => setTimeout(r, 1500));
  renderBuilder();
  return { calls: __srv.calls.length, line: document.getElementById('draftLine').textContent };
});
check(
  'a rep: nothing sent, and the line says who saves for the company',
  rep.calls === 0 && /Leaders, managers and admins save templates for the company/.test(rep.line),
  rep
);

// 3. a manager: first load saves every template
const first = await p.evaluate(async () => {
  __srv.me = { role: 'manager', full_name: 'Garrett O.' };
  B.name = 'The Expert in the Room: In-Home Sales (12 steps)';
  Services.templates.save(LIB);
  DRAFTS.pull(); // the builder opening starts a load…
  await DRAFTS.pull(true); // …and a second caller waits for the same load and the saves after it
  renderBuilder();
  return {
    saves: __srv.calls.filter(c => c.name === 'save_template_draft').map(c => [c.a.p_client_ref, c.a.p_base_rev]),
    n: LIB.list.length,
    rows: Object.keys(__srv.rows).length,
    line: document.getElementById('draftLine').textContent,
    status: DRAFTS.state.status,
  };
});
check(
  'a manager: the first load saves every template for the company',
  first.rows === first.n &&
    first.saves.every(s => s[1] === null) &&
    first.status === 'saved' &&
    /^✓ Saved for your company · /.test(first.line) &&
    /Other admins see these edits/.test(first.line),
  first
);

// 4. an edit saves a moment later, from the rev it saw
await p.fill('#tplName', 'Expert, edited');
await p.waitForTimeout(200);
const mid = await p.evaluate(() => ({
  status: DRAFTS.state.status,
  line: document.getElementById('draftLine').textContent,
}));
await p.waitForTimeout(1500);
const ed = await p.evaluate(() => {
  const last = __srv.calls.filter(c => c.name === 'save_template_draft').pop();
  return {
    base: last.a.p_base_rev,
    name: __srv.rows[EXPERT_ID].name,
    rev: __srv.rows[EXPERT_ID].rev,
    status: DRAFTS.state.status,
  };
});
check('typing shows “Saving…”', mid.status === 'saving' && mid.line === 'Saving…', mid);
check(
  'an edit saves a moment later, from the rev it saw',
  ed.base === 1 && ed.name === 'Expert, edited' && ed.rev === 2 && ed.status === 'saved',
  ed
);

// 5. someone else saved in between: the prompt, escaped; load theirs
await p.evaluate(() => __other(EXPERT_ID, d => (d.name = 'Dana’s version'), '<b>Dana R.</b>'));
await p.fill('#tplName', 'My later edit');
await p.waitForTimeout(1600);
const c1 = await p.evaluate(() => {
  const el = document.getElementById('draftConflict');
  return el
    ? {
        h: el.querySelector('h2').textContent,
        p: el.querySelector('p').textContent,
        bold: !!el.querySelector('p b'),
        btns: [...el.querySelectorAll('button')].map(b => b.textContent),
        h52: [...el.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 52),
        server: __srv.rows[EXPERT_ID].name,
        line: document.getElementById('draftLine').textContent,
      }
    : null;
});
check(
  'someone else saved in between: the prompt names them (escaped), and nothing is overwritten',
  !!c1 &&
    c1.h === 'Someone else changed this template' &&
    /<b>Dana R\.<\/b> saved “My later edit”/.test(c1.p) &&
    !c1.bold &&
    c1.btns.join('|') === 'Load their version|Keep both: save mine as a copy|Keep mine and replace theirs' &&
    c1.h52 &&
    c1.server === 'Dana’s version' &&
    /^Not saved for your company yet: someone else changed this template/.test(c1.line),
  c1
);
await p.screenshot({ path: '/tmp/shots/drafts-conflict.png' });
await p.click('[data-act=dctheirs]');
await p.waitForTimeout(400);
const t1 = await p.evaluate(() => ({
  gone: !document.getElementById('draftConflict'),
  name: B.name,
  field: document.getElementById('tplName').value,
  rev: DRAFTS._meta().rev[EXPERT_ID],
  server: __srv.rows[EXPERT_ID].rev,
}));
check(
  '“Load their version” replaces mine with theirs',
  t1.gone && t1.name === 'Dana’s version' && t1.field === 'Dana’s version' && t1.rev === t1.server,
  t1
);

// 6. keep both
await p.evaluate(() => __other(EXPERT_ID, d => (d.name = 'Dana again')));
await p.fill('#tplName', 'Mine for a copy');
await p.waitForTimeout(1600);
await p.click('[data-act=dccopy]');
await p.waitForTimeout(500);
const k2 = await p.evaluate(() => {
  const copy = LIB.list.find(t => t.name === 'Mine for a copy (my copy)');
  return {
    copy: !!copy,
    orig: tplById(EXPERT_ID).name,
    saved: copy && !!__srv.rows[copy.id],
    copyId: copy && copy.id !== EXPERT_ID,
    gone: !document.getElementById('draftConflict'),
  };
});
check(
  '“Keep both” saves mine as a copy and loads theirs',
  k2.copy && k2.copyId && k2.saved && k2.orig === 'Dana again' && k2.gone,
  k2
);

// 7. keep mine
await p.evaluate(() => {
  ACT.tedit({ dataset: { id: EXPERT_ID } });
  __other(EXPERT_ID, d => (d.name = 'Dana third'));
});
await p.fill('#tplName', 'Mine wins');
await p.waitForTimeout(1600);
await p.click('[data-act=dcmine]');
await p.waitForTimeout(500);
const m3 = await p.evaluate(() => ({
  server: __srv.rows[EXPERT_ID].name,
  by: __srv.rows[EXPERT_ID].by,
  forced: __srv.calls.some(c => c.a.p_force),
}));
check('“Keep mine” replaces theirs', m3.server === 'Mine wins' && m3.by === 'Garrett O.' && m3.forced, m3);

// 8. loading: a newer draft replaces a template with no edits here, and the card says who changed it
const pl = await p.evaluate(async () => {
  __other('tpl_csr', d => (d.name = 'CSR by Dana'));
  await DRAFTS.pull(true);
  renderBuilder();
  const card =
    [...document.querySelectorAll('.tpl small')].map(s => s.textContent).find(t => /changed by Dana R\./.test(t)) || '';
  const mine =
    [...document.querySelectorAll('.tpl small')].map(s => s.textContent).find(t => /changed by you/.test(t)) || '';
  return { name: tplById('tpl_csr').name, card, mine, prompt: !!document.getElementById('draftConflict') };
});
check(
  'a newer draft from the company replaces a template with no edits here, and cards say who changed them',
  pl.name === 'CSR by Dana' &&
    /changed by Dana R\. · just now/.test(pl.card) &&
    /changed by you · just now/.test(pl.mine) &&
    !pl.prompt,
  pl
);

// 9. deleting: here archives it; elsewhere removes it here
const del = await p.evaluate(async () => {
  const copy = LIB.list.find(t => / \(my copy\)$/.test(t.name));
  LIB.list = LIB.list.filter(t => t !== copy);
  libSave();
  await new Promise(r => setTimeout(r, 1500));
  const archived = __srv.rows[copy.id].archived;
  const r = __srv.rows.tpl_outbound;
  r.archived = true;
  r.rev++;
  r.by = 'Dana R.';
  await DRAFTS.pull(true);
  return {
    archived,
    outbound: LIB.list.some(t => t.id === 'tpl_outbound'),
    calls: __srv.calls.filter(c => c.name === 'archive_template').length,
  };
});
check(
  'deleting here hides it for the company; a deletion elsewhere removes it here',
  del.archived && !del.outbound && del.calls === 1,
  del
);

// 10. offline
await p.evaluate(() => (__srv.offline = true));
await p.fill('#tplName', 'Offline edit');
await p.waitForTimeout(1600);
const off = await p.evaluate(() => ({
  status: DRAFTS.state.status,
  line: document.getElementById('draftLine').textContent,
  local: Services.templates.load().list.find(t => t.id === EXPERT_ID).name,
}));
check(
  'offline: the line says so and the edit stays on this computer',
  off.status === 'offline' &&
    /^Offline\. Saved on this computer; it saves for your company when you’re back online\.$/.test(off.line) &&
    off.local === 'Offline edit',
  off
);
const back = await p.evaluate(async () => {
  __srv.offline = false;
  await DRAFTS.flush();
  return { status: DRAFTS.state.status, server: __srv.rows[EXPERT_ID].name };
});
check('back online: it saves', back.status === 'saved' && back.server === 'Offline edit', back);

// 11. publishing moves the rev on, without a false prompt
const pub = await p.evaluate(async () => {
  DRAFTS.pause();
  B.publishedAt = new Date().toISOString();
  Services.templates.save(LIB);
  DRAFTS.changed();
  await new Promise(r => setTimeout(r, 1500));
  const savedWhilePaused = __srv.calls.filter(c => c.name === 'save_template_draft').length;
  __srv.rows[EXPERT_ID].rev++; // publish_process moves the company's rev on
  await DRAFTS.afterPublish(EXPERT_ID);
  await new Promise(r => setTimeout(r, 1500));
  return {
    pausedOk: savedWhilePaused === __srv.calls.filter(c => c.name === 'save_template_draft').length - 1,
    prompt: !!document.getElementById('draftConflict'),
    status: DRAFTS.state.status,
    stored: !!__srv.rows[EXPERT_ID].draft.publishedAt,
  };
});
check(
  'publishing: no saves while it runs, then the next save uses the new rev (no false prompt)',
  pub.pausedOk && !pub.prompt && pub.status === 'saved' && pub.stored,
  pub
);

// 12. templates never saved from this computer (a second computer): nothing newer here takes theirs; newer edits ask
const fresh = await p.evaluate(async () => {
  const m = DRAFTS._meta();
  for (const id of ['tpl_sales', 'tpl_tune']) {
    delete m.rev[id];
    delete m.fp[id];
  }
  __other('tpl_tune', d => (d.name = 'Tune-up by Dana'));
  delete tplById('tpl_tune').editedAt;
  __other('tpl_sales', d => (d.name = 'Sales by Dana'));
  __srv.rows.tpl_sales.at = new Date(Date.now() - 3600000).toISOString();
  tplById('tpl_sales').editedAt = Date.now();
  await DRAFTS.pull(true);
  const el = document.getElementById('draftConflict');
  return { tune: tplById('tpl_tune').name, prompt: el ? el.querySelector('p').textContent : '' };
});
check(
  'a second computer: a template with nothing newer takes the company’s; one with newer edits asks first',
  fresh.tune === 'Tune-up by Dana' && /Dana R\. saved “/.test(fresh.prompt),
  fresh
);
await p.click('[data-act=dctheirs]');
await p.waitForTimeout(300);
check(
  '…and loading theirs settles it',
  await p.evaluate(() => tplById('tpl_sales').name === 'Sales by Dana' && !document.getElementById('draftConflict'))
);

await browser.close();
check('no page errors', errors.length === 0, errors);
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILS\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL SHARED DRAFT CHECKS PASSED');
