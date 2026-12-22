// The calm look on an iPad (demo mode):
//  - text is large (19 px body) in Inter, served with the app and kept for offline use
//  - Today shows the next job as one big card and the rest in a short list
//  - an answered Pass folds to one line; tapping it opens it again; Fail and N/A stay open for the note
//  - the first unanswered check is marked as the one to do next
//  - the coach button sits in the footer, not over the checklist
//  - a visit saved before this change (no openChecks) still opens
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const FIELD = process.env.FIELD_URL || 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 300);
  if (!ok) fails.push(name);
};
const ctx = await browser.newContext({
  viewport: { width: 820, height: 1180 },
  hasTouch: true,
  serviceWorkers: 'block',
});
await ctx.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.g/, r => r.abort());
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
await p.goto(FIELD);
await p.waitForTimeout(900);

// type
const type = await p.evaluate(async () => {
  await document.fonts.ready;
  return {
    size: parseFloat(getComputedStyle(document.body).fontSize),
    family: getComputedStyle(document.body).fontFamily,
    inter: document.fonts.check('19px Inter'),
    font: (await fetch('fonts/inter-latin.woff2')).status,
  };
});
check('body text is at least 19 px', type.size >= 19, type);
check(
  'Inter is the app font and loads from the app itself',
  /^"?Inter/.test(type.family) && type.inter && type.font === 200,
  type
);
const sw = await (await p.request.get(FIELD + 'sw.js')).text();
check(
  'the font is kept for offline use',
  /'fonts\/inter-latin\.woff2'/.test(sw) && /'fonts\/inter-latin-ext\.woff2'/.test(sw)
);

// Today
const today = await p.evaluate(() => ({
  next: document.querySelectorAll('.nextjob').length,
  nextHome: (document.querySelector('.nextjob b') || {}).textContent,
  later: document.querySelectorAll('.joblist .job').length,
  jobs: JOBS.length,
  first: JOBS[0] && JOBS[0].home,
}));
check(
  'Today: the next job is one big card, the rest a list',
  today.next === 1 && today.nextHome === today.first && today.later === today.jobs - 1,
  today
);

// a checklist step
await p.click('[data-act=openjob] >> nth=0');
await p.click('[data-act=start]').catch(() => {});
await p.waitForTimeout(500);
await p.evaluate(() => {
  F.idx = visibleSteps().findIndex(s => s.fields.filter(f => f.type === 'check').length > 4);
  renderField();
});
await p.waitForTimeout(200);
const firstId = await p.evaluate(() => curStep().fields.find(f => f.type === 'check').id);
check(
  'the first unanswered check is marked next',
  await p.evaluate(() => !!document.querySelector('.q.qcur [data-act=chk]'))
);
await p.click(`[data-act=chk][data-fid="${firstId}"][data-r=pass]`);
await p.waitForTimeout(150);
check(
  'a passed check folds to one line',
  await p.evaluate(
    id =>
      !!document.querySelector(`.qdone[data-fid="${id}"]`) &&
      !document.querySelector(`[data-act=chk][data-fid="${id}"]`),
    firstId
  )
);
const nextId = await p.evaluate(() => curStep().fields.filter(f => f.type === 'check')[1].id);
check(
  'the mark moves to the next unanswered check',
  await p.evaluate(id => !!document.querySelector(`.q.qcur [data-fid="${id}"]`), nextId)
);
await p.click(`.qdone[data-fid="${firstId}"]`);
await p.waitForTimeout(150);
check(
  'tapping a folded check opens it to change',
  await p.evaluate(id => !!document.querySelector(`[data-act=chk][data-fid="${id}"].on-pass`), firstId)
);
await p.click(`[data-act=chk][data-fid="${firstId}"][data-r=fail]`);
await p.waitForTimeout(150);
check(
  'a failed check stays open for the note and photo',
  await p.evaluate(
    id =>
      !!document.querySelector(`[data-act=chk][data-fid="${id}"].on-fail`) &&
      !!document.querySelector(`[data-cn="${id}"]`),
    firstId
  )
);
await p.click(`[data-act=chk][data-fid="${firstId}"][data-r=na]`);
await p.waitForTimeout(150);
check(
  'N/A stays open with its reason box',
  await p.evaluate(
    id =>
      !!document.querySelector(`[data-act=chk][data-fid="${id}"].on-na`) &&
      /not applicable/i.test((document.querySelector(`[data-cn="${id}"]`) || {}).placeholder || ''),
    firstId
  )
);
await p.fill(`[data-cn="${firstId}"]`, 'No surge protector installed');
await p.evaluate(() => renderField());
await p.waitForTimeout(150);
check(
  'a redraw while typing the reason keeps the box open',
  await p.evaluate(id => !!document.querySelector(`[data-cn="${id}"]`), firstId)
);

// coach button in the footer
const coach = await p.evaluate(() => {
  const b = document.querySelector('[data-act=coach]');
  return { inFoot: !!(b && b.closest('.ph-foot')), pos: b && getComputedStyle(b).position };
});
check('the coach button is in the footer, not floating', coach.inFoot && coach.pos === 'static', coach);
await p.click('[data-act=coach]');
await p.waitForTimeout(200);
check(
  'the coach button still opens the coach',
  await p.evaluate(() => F.coachOpen && !!document.querySelector('.sheet'))
);

// a visit saved before openChecks existed
await p.evaluate(() => {
  F.coachOpen = false;
  renderField();
});
await p.click(`[data-act=chk][data-fid="${nextId}"][data-r=pass]`);
await p.evaluate(() => {
  delete F.openChecks;
  renderField();
});
await p.waitForTimeout(150);
check(
  'an older saved visit still draws its checks',
  await p.evaluate(() => document.querySelectorAll('.qdone').length >= 1)
);
await p.click('.qdone >> nth=0');
await p.waitForTimeout(150);
check('and folded checks open on tap', await p.evaluate(() => Object.keys(F.openChecks || {}).length === 1));

check('no page errors', !errors.length, errors);
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL CALM LOOK CHECKS PASSED');
