// Upgrade 14: ethical sales psychology.
//  - additive only: every built-in template keeps every step, item and trigger it had (same ids, titles, labels, goals);
//    the new items are optional and each carries a "Psychology:" tip; word lists live in one shared file
//  - each live trigger fires on a sample line and stays quiet on a calm line
//  - scorecard: pressure or scare lines cost 4 each (8 at most) on "Stayed calm"; labeling the concern gives 4 on "Isolated"
//  - built-in versions bumped; the builder offers the newer built-in and Restore picks it up
//  - the phone shows the optional items with their tip
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { execSync } from 'node:child_process';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/',
  CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const BASE_REF = process.env.OLD_REF || 'upgrade-13-pricebook';
const old = f => {
  try {
    return execSync(`git show ${BASE_REF}:field-app/js/${f}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
};
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 700);
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail ?? '').slice(0, 700));
};
const block = p => p.route(/emqx|hivemq|fonts\.g|huggingface|jsdelivr/, r => r.abort());
const shape = () =>
  ['tech', 'sales', 'csr', 'outbound'].map(tr => {
    const t = seedFor(tr);
    return {
      tr,
      name: t.name,
      version: t.version,
      rev: t.rev,
      steps: t.steps.map(s => ({
        id: s.id,
        title: s.title,
        goal: s.goal,
        coach: s.coach || '',
        fields: s.fields.map(f => [f.id, f.label, f.type, !!f.required, f.help || '']),
        triggers: (s.triggers || []).map(x => [x.id, x.label, x.prompt, (x.phrases || []).join('|')]),
      })),
    };
  });

// the templates as they were before this upgrade
let before = null;
{
  const oc = await browser.newContext();
  const p = await oc.newPage();
  await block(p);
  for (const f of ['core.js', 'sales.js', 'tenancy.js']) {
    const src = old(f);
    if (src) await p.route('**/js/' + f, r => r.fulfill({ contentType: 'application/javascript', body: src }));
    // the old core.js still held the seed process and the conversation, since split into their own files
    if (src && f === 'core.js')
      for (const split of ['process-seed.js', 'conversation.js'])
        await p.route('**/js/' + split, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  }
  await p.goto(FIELD);
  await p.waitForTimeout(1200);
  before = await p.evaluate(`(${shape})()`);
  await oc.close();
}
const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await block(page);
await page.goto(FIELD);
await page.waitForTimeout(1200);
const after = await page.evaluate(`(${shape})()`);
{
  const lost = [];
  for (const b of before) {
    const a = after.find(x => x.tr === b.tr);
    for (const s of b.steps) {
      const n = a.steps.find(x => x.id === s.id);
      if (!n) {
        lost.push(`${b.tr}: step ${s.id} gone`);
        continue;
      }
      if (n.title !== s.title || n.goal !== s.goal || n.coach !== s.coach) lost.push(`${b.tr}: step ${s.id} reworded`);
      for (const f of s.fields) {
        const g = n.fields.find(x => x[0] === f[0]);
        if (!g || JSON.stringify(g) !== JSON.stringify(f)) lost.push(`${b.tr}: item ${f[0]} changed`);
      }
      for (const t of s.triggers) {
        const g = n.triggers.find(x => x[0] === t[0]);
        if (!g || JSON.stringify(g) !== JSON.stringify(t)) lost.push(`${b.tr}: trigger ${t[0]} changed`);
      }
      const order = n.fields.map(x => x[0]).filter(id => s.fields.some(f => f[0] === id));
      if (JSON.stringify(order) !== JSON.stringify(s.fields.map(f => f[0])))
        lost.push(`${b.tr}: step ${s.id} item order changed`);
    }
    // later upgrades may add whole steps (Know your buyer adds ss_buyer to sales); nothing else may appear or go
    const added = a.steps.filter(x => !b.steps.some(y => y.id === x.id)).map(x => x.id);
    if (added.some(id => id !== 'ss_buyer') || a.steps.length - added.length !== b.steps.length)
      lost.push(`${b.tr}: step count changed`);
  }
  check(
    'additive only: no step, item or trigger removed, reworded or reordered',
    before.length === 4 && !lost.length,
    lost
  );
}
const psy = await page.evaluate(() =>
  ['tech', 'sales', 'csr', 'outbound'].map(tr => {
    const t = seedFor(tr);
    const items = t.steps.flatMap(s => s.fields.filter(f => f.psych));
    return {
      tr,
      version: t.version,
      rev: t.rev,
      n: items.length,
      keys: [...new Set(items.map(f => f.psych))],
      optional: items.every(f => !f.required),
      tips: items.every(f => /^Psychology: /.test(f.help)),
      trig: t.steps.flatMap(s => (s.triggers || []).map(x => x.id)).filter(id => /^t_psy_/.test(id)),
    };
  })
);
check(
  'every built-in process has optional psychology items, each with a "Psychology:" tip',
  psy.every(p => p.n >= 4 && p.optional && p.tips),
  psy
);
const sales = psy.find(p => p.tr === 'sales'),
  tech = psy.find(p => p.tr === 'tech');
const all10 = [
  'permission',
  'implication',
  'priority',
  'goodnews',
  'recap',
  'costwait',
  'label',
  'cancel',
  'calmclose',
  'math',
];
check(
  'sales and tech carry all ten (permission, implication, #1 priority, good news, recap, cost of waiting, label, right to cancel, calm close, repair-vs-replace math)',
  all10.every(k => sales.keys.includes(k)) && all10.every(k => tech.keys.includes(k)),
  { sales: sales.keys, tech: tech.keys }
);
check(
  'live prompts and ethics guards in sales and tech; guards in CSR and outbound',
  [
    't_psy_worry',
    't_psy_waiting',
    't_psy_monologue',
    't_psy_replace_early',
    't_psy_pressure',
    't_psy_scare',
    't_psy_social',
  ].every(id => sales.trig.includes(id) && tech.trig.includes(id)) &&
    psy
      .filter(p => p.tr === 'csr' || p.tr === 'outbound')
      .every(p => ['t_psy_pressure', 't_psy_scare', 't_psy_social', 't_psy_worry'].every(id => p.trig.includes(id))),
  psy.map(p => [p.tr, p.trig])
);
check(
  'built-in versions bumped (version 2, rev 2 or later)',
  psy.every(p => p.version >= 2 && p.rev >= 2),
  psy.map(p => [p.tr, p.version, p.rev])
);
check(
  'word lists in one shared place, loaded before the processes',
  await page.evaluate(() => {
    const s = [...document.scripts].map(x => x.src.split('/').pop());
    return (
      typeof PSY_WORDS === 'object' &&
      s.indexOf('psychology.js') >= 0 &&
      s.indexOf('psychology.js') < s.indexOf('core.js') &&
      s.indexOf('psychology.js') < s.indexOf('sales.js')
    );
  })
);
check(
  'no company names: the outbound template uses placeholders',
  await page.evaluate(() => !/Volo/i.test(JSON.stringify([seedFor('outbound'), TRACK_DEFS, TENANT_DEMO])))
);

// each trigger fires on a sample line and stays quiet on a calm line
const cases = await page.evaluate(() => {
  const proc = salesSeed();
  const order = proc.steps.map(s => s.id);
  const idx = id => order.indexOf(id);
  const run = (lines, stepId) =>
    evalTriggers(proc, {
      tx: lines.map(([sp, text, at]) => ({ sp, text, at: at || '20:00', si: stepId || 'ss_opts' })),
      data: {},
      screen: 'step',
      idx: idx(stepId || 'ss_opts'),
      order,
    }).map(f => f.t.id);
  const words = n =>
    Array(n).fill('this option includes the coil and the warranty').join(' ').split(' ').slice(0, n).join(' ');
  const C = {
    worry: [
      run([['H', "Honestly I'm worried about the kids with that furnace."]]),
      run([['H', 'The kids are fine upstairs.']]),
    ],
    waiting: [
      run([
        ['H', "I think we'll hold off until next year."],
        ['H', 'Maybe after the summer.'],
      ]),
      run([['H', 'That timing works for us.']]),
    ],
    monologue: [
      run([
        ['R', words(70)],
        ['R', words(60)],
      ]),
      run([
        ['R', words(70)],
        ['H', 'Which one is quieter?'],
        ['R', words(60)],
      ]),
    ],
    replace: [
      run([['R', 'Honestly you probably need a new system.', '03:00']], 'ss_warm'),
      run([['R', "Let's take a look at everything first.", '03:00']], 'ss_warm'),
      run([['R', 'Honestly you probably need a new system.', '15:00']], 'ss_warm'),
    ],
    pressure: [
      run([
        ['R', 'This price is only good today.'],
        ['H', 'Okay.'],
        ['R', 'So I need you to sign today.'],
      ]),
      run([['R', 'Take the time you need. The quote is in writing.']]),
    ],
    scare: [
      run([['R', 'That furnace could kill you if you leave it.']]),
      run([['R', 'The CO reading was 2 ppm, which is in range.']]),
    ],
    social: [
      run([['R', 'Everyone in your neighborhood is getting one of these.']]),
      run([['R', 'Our reviews show most people choose the middle option, everyone gets the same warranty.']]),
    ],
  };
  return C;
});
const has = (l, id) => l.includes(id),
  n = (l, id) => l.filter(x => x === id).length;
check(
  'worry: fires on a worried line, quiet on a calm line',
  has(cases.worry[0], 't_psy_worry') && !has(cases.worry[1], 't_psy_worry'),
  cases.worry
);
check(
  'waiting: fires once on lines leaning toward waiting, quiet on a calm line',
  n(cases.waiting[0], 't_psy_waiting') === 1 && !has(cases.waiting[1], 't_psy_waiting'),
  cases.waiting
);
check(
  'monologue: fires when the rep talks through the options, quiet when the homeowner answers',
  has(cases.monologue[0], 't_psy_monologue') && !has(cases.monologue[1], 't_psy_monologue'),
  cases.monologue
);
check(
  'replacement pitch: fires in the first 10 minutes, quiet on a calm line and later',
  has(cases.replace[0], 't_psy_replace_early') &&
    !has(cases.replace[1], 't_psy_replace_early') &&
    !has(cases.replace[2], 't_psy_replace_early'),
  cases.replace
);
check(
  'ethics guard, pressure: fires per pressure line, quiet on a calm line',
  n(cases.pressure[0], 't_psy_pressure') >= 2 && !has(cases.pressure[1], 't_psy_pressure'),
  cases.pressure
);
check(
  'ethics guard, scare talk: fires, quiet on a measured line',
  has(cases.scare[0], 't_psy_scare') && !has(cases.scare[1], 't_psy_scare'),
  cases.scare
);
check(
  'ethics guard, vague social proof: fires, quiet when backed by reviews',
  has(cases.social[0], 't_psy_social') && !has(cases.social[1], 't_psy_social'),
  cases.social
);
const techCase = await page.evaluate(() => {
  const proc = seed();
  const order = proc.steps.map(s => s.id);
  const r = (text, sp, at, sid) =>
    evalTriggers(proc, {
      tx: [{ sp, text, at, si: sid }],
      data: {},
      screen: 'step',
      idx: order.indexOf(sid),
      order,
    }).map(f => f.t.id);
  return [
    r('This deal is a one time offer, you have to decide now.', 'T', '30:00', 's_present'),
    r("We'll probably wait until next year.", 'H', '31:00', 's_present'),
    r('Everything looks good on the capacitor.', 'T', '30:00', 's_present'),
  ];
});
check(
  'technician process: guards and waiting prompt fire on the phone; quiet on a calm line',
  techCase[0].includes('t_psy_pressure') &&
    techCase[1].includes('t_psy_waiting') &&
    !techCase[2].some(x => /^t_psy_/.test(x)),
  techCase
);

// scorecard
const sc = await page.evaluate(() => {
  const pts = (fired, data) =>
    Object.fromEntries(
      salesScore({ tx: [], data: data || { k_listen: 'done' } }, fired)
        .cats.flatMap(c => c.items)
        .map(i => [i.id, i.pts])
    );
  return {
    none: pts([]).calm,
    one: pts([{ tid: 't_psy_pressure', at: '20:00', quote: 'sign today' }]).calm,
    three: pts([{ tid: 't_psy_pressure' }, { tid: 't_psy_scare' }, { tid: 't_psy_pressure' }]).calm,
    iso2: pts([{ tid: 't_obj_price' }], {}).isolate,
    iso4: pts([{ tid: 't_obj_price' }], { k_label: 'done' }).isolate,
    iso10: pts([{ tid: 't_obj_price' }], { k_label: 'done', k_isolate: 'done' }).isolate,
    why: salesScore({ tx: [], data: { k_listen: 'done' } }, [
      { tid: 't_psy_scare', at: '21:00', quote: 'could kill you' },
    ])
      .cats.flatMap(c => c.items)
      .find(i => i.id === 'calm').why,
  };
});
check('Stayed calm: −4 per pressure or scare line, 8 at most', sc.none === 10 && sc.one === 6 && sc.three === 2, sc);
check(
  'Isolated: labeling the concern gives 4 instead of 2 when not fully isolated',
  sc.iso2 === 2 && sc.iso4 === 4 && sc.iso10 === 10,
  sc
);
check('the score explains the deduction', /1 pressure or scare line \(−4\)/.test(sc.why), sc.why);

// the phone: optional items with the tip, on the technician's options step (demo)
await page.setViewportSize({ width: 420, height: 900 });
await page.evaluate(() => {
  F = freshVisit(JOBS[0]);
  F.screen = 'step';
  F.idx = visibleSteps().findIndex(s => s.id === 's_present');
  setView('visit');
});
await page.waitForTimeout(400);
const ph = await page.textContent('#phone');
check(
  'phone shows the optional items with their Psychology tip',
  /Label the concern before answering it/.test(ph) && /Psychology: name the concern before you answer it/.test(ph),
  ph.slice(0, 300)
);
await page.click('[data-act=task][data-fid=k_label]');
await page.waitForTimeout(200);
check('tapping an optional item marks it done', await page.evaluate(() => F.data.k_label === 'done'));
check('field page: no errors', !errors.length, errors);

// console: the builder offers the newer built-in; Restore picks it up; built-ins still publish with no new warnings
{
  const cp = await ctx.newPage();
  const ce = [];
  cp.on('pageerror', e => ce.push(String(e)));
  await block(cp);
  await cp.setViewportSize({ width: 1400, height: 950 });
  await cp.goto(CON);
  await cp.waitForTimeout(1200);
  await cp.evaluate(() => {
    const t = LIB.list.find(x => x.track === 'sales' && x.builtin);
    t.rev = 1;
    t.version = 3;
    for (const s of t.steps) {
      s.fields = s.fields.filter(f => !f.psych);
      s.triggers = (s.triggers || []).filter(x => !/^t_psy_/.test(x.id));
    }
    B = t;
    LIB.editing = t.id;
    V.sel = t.steps[0].id;
    setView('builder');
  });
  await cp.waitForSelector('#builtinNewer', { timeout: 5000 });
  check(
    'builder says a newer built-in is available',
    /newer built-in version/.test(await cp.textContent('#builtinNewer'))
  );
  await cp.click('[data-act=reset]');
  await cp.waitForTimeout(400);
  const r = await cp.evaluate(() => ({
    rev: B.rev,
    version: B.version,
    n: B.steps.flatMap(s => s.fields).filter(f => f.psych).length,
    t: B.steps.flatMap(s => s.triggers || []).filter(x => /^t_psy_/.test(x.id)).length,
    note: !!document.getElementById('builtinNewer'),
  }));
  check(
    'Restore picks up the new items and prompts (publish count kept)',
    r.rev === (await cp.evaluate(() => salesSeed().rev)) && r.version === 3 && r.n >= 10 && r.t === 7 && !r.note,
    r
  );
  const bi = await cp.evaluate(() =>
    ['tech', 'sales', 'csr', 'outbound'].map(tr => {
      const c = publishChecks(seedFor(tr));
      return [tr, c.problems.length, c.warnings.filter(w => !w.pb).length];
    })
  );
  check(
    'built-in templates still publish with no problems and no new warnings',
    bi.every(([, p, w]) => !p && !w),
    bi
  );
  // builder: the monologue trigger shows its own setting
  await cp.evaluate(() => {
    V.sel = 'ss_opts';
    V.topen = 't_psy_monologue';
    renderBuilder();
  });
  await cp.waitForTimeout(200);
  check(
    'builder: the monologue trigger has its word setting',
    (await cp.locator('#tgmw-t_psy_monologue').count()) === 1 &&
      (await cp.inputValue('#tgmw-t_psy_monologue')) === '120'
  );
  check('console: no errors', !ce.length, ce);
}
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
