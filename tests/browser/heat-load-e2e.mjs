// The heat load: the wall insulation a person types is what the load uses, 0 (no insulation) included.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
let bad = 0;
const check = (name, ok, got) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' got ' + JSON.stringify(got)}`);
  if (!ok) bad++;
};
const page = await (await browser.newContext({ viewport: { width: 420, height: 860 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.g/, r => r.abort());
await page.goto('http://localhost:8765/');
await page.evaluate(() => localStorage.setItem('whcoach_role', JSON.stringify('sales')));
await page.reload();
await page.click('[data-act=openjob] >> nth=0');
await page.click('[data-act=start]');
await page.waitForFunction(() => typeof F !== 'undefined' && F.data);
// the heat load on its own page, one 1,500 sq ft system, everything else left blank
await page.evaluate(() => {
  const i = visibleSteps().findIndex(s => s.hh === 'load');
  if (i < 0) throw new Error('no heat load step for sales');
  Object.assign(HH.home(), { sqft: 1500, stories: '1' });
  F.idx = i;
  renderField();
});
/** Type the wall R-value the way a person does, then read the Walls line off the screen. */
async function walls(r) {
  await page.fill('#hh-load-wallR', r);
  await page.locator('#hh-load-wallR').blur();
  await page.waitForTimeout(200);
  return page.evaluate(() => {
    const row = [...document.querySelectorAll('.hh-row')].find(x => x.querySelector('span').textContent === 'Walls');
    return row ? Number(row.querySelector('.n').textContent.replace(/,/g, '')) : null;
  });
}
const r13 = await walls('13'),
  blank = await walls(''),
  none = await walls('0'),
  r4 = await walls('4'),
  r2 = await walls('2');
check('R-13 shows a wall load', r13 > 0, r13);
check('blank still counts as R-13', blank === r13, { blank, r13 });
check('0 (no insulation) counts as a bare wall, about R-4', none === r4, { none, r4 });
check('a bare wall lets in over three times the heat of R-13', none > r13 * 3, { none, r13 });
check('no wall is worse than a bare one', r2 === r4, { r2, r4 });
check('no page errors', errors.length === 0, errors);
await browser.close();
process.exit(bad ? 1 : 0);
