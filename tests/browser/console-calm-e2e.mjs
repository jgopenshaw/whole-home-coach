// The calm leader console (demo mode):
//  - Inter served with the console; body text 16 px or more
//  - a side menu in three groups (Today, Coach the team, Set up); on a narrow screen it becomes a bar across the top
//  - Live monitor opens on the overview: Needs you, On a visit now, So far today; choosing a tech opens the
//    full view of that visit, and "‹ Live monitor" goes back; running a demo opens Dylan's visit
//  - Dashboards overview: one line on what moved, four numbers, the filters behind one control
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const CON = process.env.CONSOLE_URL || 'http://localhost:8766/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 300);
  if (!ok) fails.push(name);
};
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.route(/emqx|hivemq|huggingface|jsdelivr|fonts\.g/, r => r.abort());
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
await p.goto(CON);
await p.waitForTimeout(1500);

const type = await p.evaluate(async () => {
  await document.fonts.ready;
  return {
    size: parseFloat(getComputedStyle(document.body).fontSize),
    family: getComputedStyle(document.body).fontFamily,
    font: (await fetch('fonts/inter-latin.woff2')).status,
    google: !!document.querySelector('link[href*="fonts.googleapis"]'),
  };
});
check(
  'Inter, served with the console, body 16 px or more',
  /^"?Inter/.test(type.family) && type.font === 200 && !type.google && type.size >= 16,
  type
);

const menu = await p.evaluate(() =>
  [...document.querySelectorAll('.sidenav .navgroup')].map(g => ({
    head: g.querySelector('.navhead').textContent,
    items: [...g.querySelectorAll('button')].filter(b => !b.hidden).map(b => b.id),
  }))
);
check(
  'side menu: three groups with every screen',
  menu.length === 3 &&
    menu[0].head === 'Today' &&
    menu[1].head === 'Coach the team' &&
    menu[2].head === 'Set up' &&
    ['tab-monitor', 'tab-visits', 'tab-scoreboard'].every(id => menu[0].items.includes(id)) &&
    ['tab-dash', 'tab-insights', 'tab-coaching', 'tab-team'].every(id => menu[1].items.includes(id)) &&
    ['tab-builder', 'tab-settings'].every(id => menu[2].items.includes(id)),
  menu
);

// Live monitor overview
const over = await p.evaluate(() => ({
  over: !!document.querySelector('.mon-over'),
  sects: [...document.querySelectorAll('.mon-sec .sect, .mon-aside .sect')].map(h => h.textContent),
  rows: document.querySelectorAll('.mon-row').length,
  techs: cards().length,
  needs: document.querySelectorAll('.mon-need').length,
  detail: !!document.querySelector('[data-act=monback]'),
}));
check(
  'Live monitor opens on the calm overview',
  over.over &&
    !over.detail &&
    over.sects.includes('Needs you') &&
    over.sects.includes('On a visit now') &&
    over.sects.includes('So far today') &&
    over.rows === over.techs &&
    over.needs >= 1,
  over
);
await p.click('.mon-row >> nth=1');
await p.waitForTimeout(400);
const det = await p.evaluate(() => ({
  mon: V.mon,
  back: !!document.querySelector('[data-act=monback]'),
  over: !!document.querySelector('.mon-over'),
}));
check('choosing a tech opens that visit', det.mon && det.back && !det.over, det);
await p.click('[data-act=monback]');
await p.waitForTimeout(300);
check(
  '‹ Live monitor goes back to the overview',
  await p.evaluate(() => !V.mon && !!document.querySelector('.mon-over'))
);
await p.click('[data-act=autoplaytech]');
await p.waitForTimeout(1200);
check(
  'running a demo opens Dylan’s visit',
  await p.evaluate(() => V.mon === 'dylan' && !!document.querySelector('[data-act=monback]'))
);

// Dashboards overview
await p.click('#tab-dash');
await p.waitForTimeout(800);
const dash = await p.evaluate(() => ({
  kpis: document.querySelectorAll('.kpis .kpi').length,
  lead: (document.querySelector('.dlead') || {}).textContent,
  chips: document.querySelectorAll('.dfilters .fchip').length,
  sum: (document.querySelector('[data-act=dfilters]') || {}).textContent,
}));
check(
  'Dashboards overview: four numbers, a one-line summary, filters folded away',
  dash.kpis === 4 &&
    /Close rate is up/.test(dash.lead || '') &&
    dash.chips === 0 &&
    /Last 90 days · All pods/.test(dash.sum || ''),
  dash
);
await p.click('[data-act=dfilters]');
await p.waitForTimeout(200);
check(
  'the filter control opens the filters',
  await p.evaluate(() => document.querySelectorAll('.dfilters .fchip').length >= 6)
);
await p.click('.dfilters [data-k=pod]');
await p.waitForTimeout(300);
check(
  'a filter changes the summary',
  await p.evaluate(
    () =>
      /North/.test(document.querySelector('[data-act=dfilters]').textContent) &&
      /Pod North/.test(document.querySelector('.dlead').textContent)
  )
);

// narrow screen: the menu is a bar across the top, and nothing spills sideways
await p.setViewportSize({ width: 820, height: 1180 });
await p.waitForTimeout(300);
const narrow = await p.evaluate(() => {
  const s = document.querySelector('.side').getBoundingClientRect();
  return { w: s.width, h: s.height, top: s.top, spill: document.documentElement.scrollWidth - innerWidth };
});
check(
  'narrow screen: the menu becomes a top bar, no sideways scroll',
  narrow.w >= 800 && narrow.h < 100 && narrow.top === 0 && narrow.spill <= 0,
  narrow
);

check('no page errors', !errors.length, errors);
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL CALM CONSOLE CHECKS PASSED');
