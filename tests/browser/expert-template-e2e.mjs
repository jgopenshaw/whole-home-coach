// Expert in the Room, PR 3: the 12-step built-in template.
//  - every step carries all the template fields, in the right parts, with the Question coach on the communication
//    steps only; process-level three questions; unique field ids; only known placeholders; generic text
//  - console (demo): it is in the sales column of the Process Builder; an existing library gets it once, and a
//    deleted copy stays deleted; "Save a copy" keeps every field; "Restore built-in version" restores this template
//  - field: every step opens on the phone with no raw {{...}} and no errors
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {},
  errors = [];
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 700);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const block = p => p.route(/huggingface|jsdelivr|emqx|hivemq|fonts\.g/, r => r.abort());

/* ---------- 1. the template itself ---------- */
{
  const p = await browser.newPage();
  p.on('pageerror', e => errors.push('console: ' + e));
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const t = expertSeed();
    const KNOWN = new Set([
      ...CompanyProfile.FIELDS.map(f => f.key),
      'reason_1',
      'reason_2',
      'reason_3',
      'top_pain',
      'pain_2',
      'pain_3',
      'quote',
      'person',
      'room',
      'priority',
      'desired_outcome',
      'lead_source',
    ]);
    const need = [
      'part',
      'earns',
      'goal',
      'purpose',
      'psychology',
      'keyLines',
      'checkIn',
      'exit',
      'watchOuts',
      'captures',
      'questionSet',
    ];
    const missing = t.steps.flatMap(s =>
      need
        .filter(k => s[k] == null || (Array.isArray(s[k]) && !s[k].length && k !== 'keyLines'))
        .map(k => s.key + '.' + k)
    );
    const all = JSON.stringify(t);
    const ph = [...all.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/g)].map(m => m[1]);
    const ids = t.steps.flatMap(s => s.fields.map(f => f.id));
    const fieldIds = new Set(ids);
    const exitRefs = t.steps.flatMap(s =>
      [...(s.exit.done || []), ...(s.exit.filled || []), ...Object.keys(s.exit.equals || {})].filter(
        id => !s.fields.some(f => f.id === id)
      )
    );
    const equalsOk = t.steps.every(s =>
      Object.entries(s.exit.equals || {}).every(([id, v]) =>
        (s.fields.find(f => f.id === id).options || []).includes(v)
      )
    );
    return {
      n: t.steps.length,
      titles: t.steps.map(s => s.title),
      parts: t.steps.map(s => s.part),
      comm: t.steps.filter(s => s.qe.on).map(s => s.key),
      commFlag: t.steps.every(s => s.comm === s.qe.on && (!s.qe.on || !!s.qe.stage)),
      q3: t.questions3.map(q => q.text + ' ' + q.effort),
      earns: t.steps.every(s => s.earns.length && s.earns.every(e => ['q1', 'q2', 'q3'].includes(e))),
      checkIn: t.steps.every(s => s.checkIn.q1 && s.checkIn.q2 && s.checkIn.q3),
      missing,
      unknownPh: ph.filter(k => !KNOWN.has(k)),
      dupIds: ids.filter((id, i) => ids.indexOf(id) !== i),
      exitRefs,
      equalsOk,
      sets: t.steps.map(s => s.questionSet),
      banned:
        all.match(
          /\b(DISC|SPIN|Sandler|Costco|Home Depot|Lowe'?s|Phoenix|Arizona|Driver|Socializer|Relater|Analytical)\b/gi
        ) || [],
      fieldIds: fieldIds.size,
    };
  });
  check('12 steps, in order', r.n === 12 && r.titles[0] === 'Prepare' && r.titles[11] === 'After the yes', r.titles);
  check(
    'the four parts, in order',
    r.parts.join('|') ===
      'Earn trust|Earn trust|Earn trust|Earn trust|Find the gap|Find the gap|Make it simple|Make it simple|Commit|Commit|Commit|Commit',
    r.parts
  );
  check(
    'the Question coach is on for steps 2, 3, 4, 5, 7, 8, 9, 10 and 11 only, each with a stage',
    r.comm.join() === 'arrive,introduction,contract,discovery,findings,options,checkin,close,objections' && r.commFlag,
    r.comm
  );
  check(
    'the three questions with the effort split',
    r.q3.join('|') === 'Are you the right company? 85|Do you have the right solution? 10|Is the price fair? 5',
    r.q3
  );
  check('every step has every template field filled in', !r.missing.length && r.earns && r.checkIn, r.missing);
  check('only known placeholders (company details and live captures)', !r.unknownPh.length, r.unknownPh);
  check('field ids are unique', !r.dupIds.length, r.dupIds);
  check(
    'every exit test points at its own step’s items and real choices',
    !r.exitRefs.length && r.equalsOk,
    r.exitRefs
  );
  check(
    'each step links to its own question set',
    new Set(r.sets).size === 12 && r.sets.every(s => /^expert\.[a-z]+$/.test(s)),
    r.sets
  );
  check('generic: no company, partner, region or outside-method names', !r.banned.length, r.banned);
  await p.close();
}

/* ---------- 2. console, demo: the Process Builder ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('builder: ' + e));
  p.on('dialog', d => d.accept());
  await block(p);
  await p.goto(CON);
  await p.waitForTimeout(900);
  await p.click('#tab-builder');
  await p.waitForTimeout(500);
  const col = await p.textContent('.tplcard');
  check(
    'it is in the Process Builder, under sales consultants, and the active sales template is unchanged',
    /The Expert in the Room: In-Home Sales \(12 steps\)/.test(col) &&
      (await p.evaluate(
        () => LIB.active.sales === 'tpl_sales' && LIB.list.find(t => t.id === EXPERT_ID).track === 'sales'
      )),
    col.slice(0, 300)
  );
  // an older library (made before this template) gets it once; a deleted copy stays deleted
  const up = await p.evaluate(() => {
    const old = Services.templates.load();
    old.list = old.list.filter(t => t.id !== EXPERT_ID);
    delete old.seen;
    Services.templates.save(old);
    libInit();
    const added = LIB.list.filter(t => t.id === EXPERT_ID).length;
    LIB.list = LIB.list.filter(t => t.id !== EXPERT_ID);
    libSave();
    libInit();
    return { added, after: LIB.list.filter(t => t.id === EXPERT_ID).length };
  });
  check(
    'an existing library gets the template once, and deleting it keeps it gone',
    up.added === 1 && up.after === 0,
    up
  );
  // put it back, copy it, restore it
  const cp = await p.evaluate(() => {
    const lib = Services.templates.load();
    lib.seen = [];
    Services.templates.save(lib);
    libInit();
    const t = tplById(EXPERT_ID);
    const c = tplCopy(t, 'Our version');
    const keeps = c.steps.every(
      (s, i) => JSON.stringify(s.keyLines) === JSON.stringify(t.steps[i].keyLines) && s.exit && s.purpose
    );
    B = t;
    B.steps[1].goal = 'Changed';
    ACT.reset();
    return { keeps, restored: B.steps[1].goal, name: B.name, n: B.steps.length, q3: (B.questions3 || []).length };
  });
  check('“Save a copy” keeps every template field', cp.keeps, cp);
  check(
    '“Restore built-in version” restores this template, not the other sales one',
    cp.restored !== 'Changed' && /Expert in the Room/.test(cp.name) && cp.n === 12 && cp.q3 === 3,
    cp
  );
  await ctx.close();
}

/* ---------- 3. field: every step opens ---------- */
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
  const seen = await p.evaluate(() => {
    P = expertSeed();
    const res = [];
    visibleSteps().forEach((s, i) => {
      F.idx = i;
      renderField();
      const t = document.body.innerText;
      res.push({ title: s.title, raw: /\{\{|\}\}/.test(t), shown: t.includes(s.title) });
    });
    return res;
  });
  check(
    'every step opens on the phone, with no raw {{...}}',
    seen.length === 12 && seen.every(x => x.shown && !x.raw),
    seen.filter(x => !x.shown || x.raw)
  );
  await ctx.close();
}

await browser.close();
check('no page errors', errors.length === 0, errors);
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.log('FAILS\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL EXPERT TEMPLATE CHECKS PASSED');
