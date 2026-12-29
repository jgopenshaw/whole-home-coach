// Home Health sections in both apps (demo mode, no backend).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('/tmp/shots', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const out = {};
async function open(url, size) {
  const page = await (await browser.newContext({ viewport: size })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.g/, r => r.abort());
  await page.goto(url);
  await page.waitForTimeout(1200);
  return { page, errors };
}
for (const track of ['tech', 'sales']) {
  const { page, errors } = await open('http://localhost:8765/', { width: 420, height: 860 });
  await page.evaluate(t => {
    localStorage.setItem('whcoach_role', JSON.stringify(t));
  }, track);
  await page.reload();
  await page.waitForTimeout(1200);
  await page.click('[data-act=openjob] >> nth=0');
  await page.waitForSelector('[data-act=start]');
  await page.click('[data-act=start]');
  await page.waitForTimeout(500);
  const titles = await page.evaluate(() => visibleSteps().map(s => (s.special === 'hh' ? '[HH] ' : '') + s.title));
  out[track + 'Steps'] = titles;
  // walk to each HH step, fill demo values, check it renders
  const hhIdx = await page.evaluate(() =>
    visibleSteps()
      .map((s, i) => (s.special === 'hh' ? i : -1))
      .filter(i => i >= 0)
  );
  const seen = {};
  for (const i of hhIdx) {
    await page.evaluate(i => {
      F.idx = i;
      renderField();
    }, i);
    await page.waitForTimeout(150);
    await page.click('[data-act=demofill]');
    await page.waitForTimeout(150);
    const k = await page.evaluate(() => curStep().hh);
    seen[k] = (await page.textContent('.ph-body')).replace(/\s+/g, ' ').slice(0, 160);
    if (k === 'load' || k === 'bundle' || k === 'score' || k === 'hvac')
      await page.screenshot({ path: `/tmp/shots/hh-${track}-${k}.png`, fullPage: true });
  }
  out[track + 'Seen'] = seen;
  out[track + 'Summary'] = await page.evaluate(() => HH.summary());
  // interaction: add a system, type sq ft, toggle a bundle item
  const hv = await page.evaluate(() => visibleSteps().findIndex(s => s.hh === 'air'));
  await page.evaluate(i => {
    F.idx = i;
    renderField();
  }, hv);
  await page.click('[data-hh=addunit]');
  await page.fill('#hh-usq', '900');
  await page.dispatchEvent('#hh-usq', 'change');
  out[track + 'Units'] = await page.evaluate(() => HH.units().map(u => u.name + ':' + (u.sqft || '')));
  out[track + 'Errors'] = errors;
}
{
  // console: builder + admin
  const { page, errors } = await open('http://localhost:8766/', { width: 1360, height: 900 });
  await page.click('#tab-builder');
  await page.waitForTimeout(400);
  out.consoleRail = (await page.textContent('.steplist')).replace(/\s+/g, ' ').slice(0, 400);
  await page.click('.steplist button:has-text("Air quality")');
  await page.waitForTimeout(200);
  const before = await page.locator('[data-hh=bfield]').count();
  await page.click('[data-hh=bfield] >> nth=0');
  await page.waitForTimeout(200);
  out.consoleItemOff = await page.evaluate(() => bStep(V.sel).off);
  await page.click('[data-hh=onoff]');
  await page.waitForTimeout(200);
  out.consoleStepOn = await page.evaluate(() => bStep(V.sel).on);
  out.consoleLibrary = await page.locator('#hhAdd option').allTextContents();
  if (out.consoleLibrary.length) {
    await page.click('[data-hh=badd]');
    await page.waitForTimeout(200);
    out.consoleAdded = await page.evaluate(() => bStep(V.sel).title);
  }
  await page.screenshot({ path: '/tmp/shots/hh-console-builder.png', fullPage: true });
  out.consoleItems = before;
  await page.click('#tab-admin');
  await page.waitForTimeout(400);
  await page.click('[data-act=admtab][data-v=bundles]');
  await page.waitForTimeout(300); // prices are in Admin > Bundles and bonuses (0.48.0)
  await page.click('[data-act=buedit][data-id=wh]');
  await page.fill('[data-bu="projects.2.amount"]', '3999');
  await page.click('[data-act=busave]');
  await page.waitForTimeout(300);
  out.consolePricing = await page.evaluate(() => Bundles.get().projects[2].amount);
  await page.screenshot({ path: '/tmp/shots/hh-console-settings.png', fullPage: true });
  // the console's own demo visit still runs
  await page.click('#tab-monitor');
  await page.waitForTimeout(400);
  out.consoleErrors = errors;
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
