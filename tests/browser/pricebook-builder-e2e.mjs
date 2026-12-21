// Upgrade 13 (console): the price book card and the checks before publishing.
//  - the options step shows the Price book card; edits land in the template, "These are our real prices" marks it
//  - the template's price book reaches the field app's options screen (names and prices)
//  - publish checks: problems block publishing, warnings can be published anyway, each line has "Show me"
//  - built-in templates have no problems and no warnings except the price book until it is marked as real
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/',
  FIELD = process.env.FIELD_URL || 'http://localhost:8765/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '');
  if (!ok) fails.push(name + ': ' + JSON.stringify(detail));
};
const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.route(/emqx|hivemq|fonts\.g|huggingface|jsdelivr/, r => r.abort());
await page.goto(CON);
await page.waitForTimeout(1000);
await page.evaluate(() => {
  const t = LIB.list.find(x => x.track === 'tech' && x.builtin);
  B = t;
  LIB.editing = t.id;
  V.sel = t.steps.find(s => s.special === 'proposal').id;
  setView('builder');
});
await page.waitForSelector('#pricebookCard', { timeout: 5000 });
check(
  'options step shows the Price book card',
  (await page.locator('#pricebookCard').count()) === 1 && /Quote on site/.test(await page.textContent('#pricebookCard'))
);
await page.fill('[data-pb="names.recommended"]', 'Repair and protect plus');
await page.fill('[data-pb="plan.short"]', 'Peace of Mind Plan');
await page.fill('[data-pb="plan.name"]', 'Peace of Mind Plan, 1 year');
await page.fill('[data-pb="plan.price"]', '199');
const fid = await page.evaluate(
  () => B.steps.flatMap(s => s.fields).find(f => f.type === 'check' && f.label === 'Condensate drain').id
);
await page.fill(`[data-pbc="${fid}"]`, '210');
await page.check('[data-pbset]');
await page.waitForTimeout(200);
const pb = await page.evaluate(() => B.pricebook);
check(
  'edits land in the template',
  pb.names.recommended === 'Repair and protect plus' &&
    pb.plan.price === 199 &&
    pb.plan.short === 'Peace of Mind Plan' &&
    pb.set === true,
  pb
);
check(
  "a check's repair price is edited in the list",
  (await page.evaluate(f => B.steps.flatMap(s => s.fields).find(x => x.id === f).rec.price, fid)) === 210
);
await page.locator('#pricebookCard').screenshot({ path: '/tmp/shots/u13-pricebook.png' });
const tpl = await page.evaluate(() => JSON.stringify(B));

// the template reaches the field app's options screen (published templates load the same way)
{
  const fp = await ctx.newPage();
  const fe = [];
  fp.on('pageerror', e => fe.push(String(e)));
  await fp.route(/emqx|hivemq|fonts\.g|huggingface|jsdelivr/, r => r.abort());
  await fp.goto(FIELD);
  await fp.waitForTimeout(1200);
  await fp.evaluate(t => {
    P = JSON.parse(t);
    F = freshVisit();
    F.data.f_age = 14;
    for (const s of P.steps)
      for (const f of s.fields)
        if (f.type === 'check')
          F.data[f.id] = f.label === 'Condensate drain' ? { r: 'fail', note: 'Slow drain' } : { r: 'pass' };
  }, tpl);
  const pr = await fp.evaluate(() => {
    const p = proposal();
    return p.tiers.map(t => ({ name: t.name, total: t.total, lines: t.lines.map(l => [l.name, l.price]) }));
  });
  check('options screen uses the price book names', pr[1].name === 'Repair and protect plus' && pr.length === 3, pr);
  check(
    'options screen uses the repair price and the plan',
    JSON.stringify(pr[0].lines) === JSON.stringify([['Clear and treat condensate drain', 210]]) &&
      pr[1].lines.some(l => l[0] === 'Peace of Mind Plan, 1 year' && l[1] === 199),
    pr
  );
  check('field page: no errors', !fe.length, fe);
  await fp.close();
}

// publish checks: problems block
await page.evaluate(() => {
  const t = JSON.parse(JSON.stringify(B));
  t.id = 'tpl_check';
  t.name = 'Check me';
  t.builtin = false;
  const s0 = t.steps[0];
  s0.title = '';
  s0.fields.push({ id: 'dup1', type: 'pick', label: 'One choice', options: ['Only'] });
  s0.fields.push({ id: 'dup1', type: 'reading', label: 'Backwards', min: 5, max: 2 });
  s0.fields.push({ id: 'noname', type: 'text', label: '' });
  t.steps[1].cond = ['Steam boiler'];
  t.steps.push({
    id: 's_empty',
    title: 'Empty step',
    goal: '',
    coach: '',
    fields: [],
    triggers: [{ id: 't_nowords', kind: 'phrase', label: 'Silent', phrases: [], prompt: '' }],
  });
  t.steps.flatMap(s => s.fields).filter(f => f.type === 'check' && f.rec)[0].rec.price = null;
  t.pricebook.set = false;
  LIB.list.push(t);
  B = t;
  LIB.editing = t.id;
  V.sel = t.steps[0].id;
  renderBuilder();
});
const v0 = await page.evaluate(() => B.version);
await page.click('[data-act=publish]');
await page.waitForSelector('#pubChecks');
const pc = await page.textContent('#pubChecks');
check(
  'problems listed: unnamed step and item, short pick list, low above high, unknown system type, duplicate id',
  /A step has no name/.test(pc) &&
    /has no name/.test(pc.replace('A step has no name', '')) &&
    /needs at least two choices/.test(pc) &&
    /low limit \(5\) is above the high limit \(2\)/.test(pc) &&
    /system types that do not exist: Steam boiler/.test(pc) &&
    /share the id "dup1"/.test(pc),
  pc.slice(0, 600)
);
check(
  'warnings listed: nothing to fill in, trigger without words or prompt, unpriced check, price book not real',
  /"Empty step" has nothing to fill in/.test(pc) &&
    /has no words to listen for/.test(pc) &&
    /has no prompt/.test(pc) &&
    /has no repair price/.test(pc) &&
    /not marked as your real prices/.test(pc),
  pc.slice(0, 900)
);
check(
  'problems block publishing (no Publish anyway, version unchanged)',
  (await page.locator('[data-act=publishgo]').count()) === 0 && (await page.evaluate(() => B.version)) === v0
);
await page.locator('#pubChecks').screenshot({ path: '/tmp/shots/u13-checks.png' });
// Show me goes to the step and item
await page.locator('#pubChecks [data-act=pubshow]', { hasText: 'Show me' }).nth(2).click();
await page.waitForTimeout(200);
check(
  'Show me opens the step and the item',
  await page.evaluate(() => V.sel === B.steps[0].id && V.open === 'dup1'),
  await page.evaluate(() => [V.sel, V.open])
);
// fix the problems: warnings remain, Publish anyway works
await page.evaluate(() => {
  const s0 = B.steps[0];
  s0.title = 'Arrive';
  s0.fields = s0.fields.filter(f => !['dup1', 'noname'].includes(f.id));
  B.steps[1].cond = null;
  renderBuilder();
});
await page.click('[data-act=publish]');
await page.waitForSelector('#pubChecks');
check(
  'only warnings now: Publish anyway offered',
  (await page.locator('[data-act=publishgo]').count()) === 1 &&
    /you can publish anyway/.test(await page.textContent('#pubChecks'))
);
await page.click('[data-act=publishgo]');
await page.waitForTimeout(600);
check('Publish anyway publishes (new version)', (await page.evaluate(() => B.version)) === v0 + 1);
// built-in templates
const bi = await page.evaluate(() =>
  ['tech', 'sales', 'csr', 'outbound'].map(tr => {
    const t = seedFor(tr);
    const c = publishChecks(t);
    return [
      tr,
      c.problems.map(x => x.text),
      c.warnings.filter(x => !x.pb && !x.price).map(x => x.text),
      c.warnings.filter(x => x.pb).length,
    ];
  })
);
check(
  'built-in templates: no problems, no warnings except the price book until marked real',
  bi.every(([tr, p, w, pbw]) => !p.length && !w.length && (tr === 'tech' ? pbw === 1 : pbw === 0)),
  bi
);
const biReal = await page.evaluate(() => {
  const t = seedFor('tech');
  t.pricebook.set = true;
  return publishChecks(t);
});
check(
  'built-in technician template with the price book marked real: no warnings at all',
  !biReal.problems.length && !biReal.warnings.length,
  biReal
);
check('no page errors', !errors.length, errors);
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
await browser.close();
process.exit(fails.length ? 1 : 0);
