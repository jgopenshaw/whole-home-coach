// The hosted pitch demo, built by scripts/build-pitch-demo.sh:
//  - the console loads its sample-data stand-in and shows the "Sample data" bar, with no page errors
//  - Dashboards and Call insights show their sample screens (the whole demo is sample data)
//  - a real signed-in account (no DEMO_PITCH) still gets the plain "not built yet" card, never sample data
//  - each demo console makes its own pod codes, so no two people's demos share a live link
//  - the field app in the build runs in demo mode
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = new URL('../..', import.meta.url).pathname;
execFileSync('bash', ['scripts/build-pitch-demo.sh'], { cwd: root, stdio: 'ignore' });
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
function serve(dir) {
  const srv = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = await readFile(join(dir, path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise(r => srv.listen(0, () => r({ srv, url: `http://localhost:${srv.address().port}/` })));
}
const con = await serve(join(root, 'dist/pitch-demo/leader-console'));
const field = await serve(join(root, 'dist/pitch-demo/field-app'));

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const fails = [],
  out = {};
const check = (name, ok, detail) => {
  out[name] = ok ? 'pass' : 'FAIL ' + JSON.stringify(detail ?? '').slice(0, 300);
  if (!ok) fails.push(name);
};
const errors = [];
const open = async (url, viewport) => {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  await ctx.route(/emqx|hivemq|huggingface|jsdelivr|sample\.invalid/, r => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await p.waitForTimeout(2000);
  return { ctx, p };
};

const a = await open(con.url, { width: 1440, height: 900 });
check(
  'console: sample data bar, signed in as the sample leader',
  await a.p.evaluate(() => /Sample data · pitch demo/.test(document.body.textContent) && signedIn())
);
await a.p.click('#tab-dash');
await a.p.waitForTimeout(800);
check(
  'Dashboards: the sample company overview',
  await a.p.evaluate(
    () =>
      /Company overview/.test(document.querySelector('#app').textContent) &&
      document.querySelectorAll('.kpis .kpi').length === 4
  )
);
await a.p.click('#tab-insights');
await a.p.waitForTimeout(800);
check(
  'Call insights: the sample screen, not the "on its visit page" card',
  await a.p.evaluate(
    () =>
      !/Call insights for a real call are on its visit page/.test(document.querySelector('#app').textContent) &&
      document.querySelector('#app').textContent.length > 400
  )
);
const realCard = await a.p.evaluate(() => {
  CONFIG.DEMO_PITCH = false; // what a real signed-in account looks like
  V.view = 'dash';
  renderDash();
  const t = document.querySelector('#app').textContent;
  CONFIG.DEMO_PITCH = true;
  return t;
});
check(
  'a real signed-in account still gets the plain card, no sample dashboards',
  /not built yet/.test(realCard) && !/Company overview/.test(realCard),
  realCard.slice(0, 200)
);

await a.p.click('#tab-team');
await a.p.waitForTimeout(800);
const codesA = await a.p.evaluate(() =>
  (document.querySelector('#app').textContent.match(/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/g) || []).sort()
);
const b = await open(con.url, { width: 1440, height: 900 });
await b.p.click('#tab-team');
await b.p.waitForTimeout(800);
const codesB = await b.p.evaluate(() =>
  (document.querySelector('#app').textContent.match(/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/g) || []).sort()
);
check(
  'each demo console has its own pod codes, never the retired shared one',
  codesA.length === 2 &&
    codesB.length === 2 &&
    codesA.every(c => !codesB.includes(c)) &&
    !codesA.includes('SFBD-H8SJ-Y37H'),
  { codesA, codesB }
);

const f = await open(field.url, { width: 820, height: 1180 });
check(
  'field app: runs in demo mode with the next job card',
  await f.p.evaluate(() => !!document.querySelector('.nextjob') && Services.mode === 'mock')
);

check('no page errors', !errors.length, errors);
await browser.close();
con.srv.close();
field.srv.close();
console.log(JSON.stringify(out, null, 1));
if (fails.length) {
  console.error('FAILED:\n' + fails.join('\n'));
  process.exit(1);
}
console.log('ALL PITCH DEMO CHECKS PASSED');
