// The marketing website (website/), served by this test:
//  - every page fits phones, iPads and computers with nothing past the edge, and nothing loads from another site
//  - every link leads to a page or a section that exists
//  - both forms reach Netlify: a name, the spam trap, required fields, and a thank you page that exists
//  - buttons are at least 52 px tall, and the site stays out of search results until launch
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '../../website');
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};
const server = createServer((req, res) => {
  const path = normalize(new URL(req.url, 'http://site').pathname);
  const file = join(site, path === '/' ? 'index.html' : path);
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(ready => server.listen(0, '127.0.0.1', ready));
const base = `http://127.0.0.1:${server.address().port}`;

const fails = [];
const check = (name, ok, detail) => {
  console.log((ok ? 'pass ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(detail ?? '')));
  if (!ok) fails.push(name);
};
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const page = await browser.newPage();
const outside = [];
const missing = [];
page.on('request', r => r.url().startsWith(base) || outside.push(r.url()));
page.on('response', r => r.status() >= 400 && missing.push(r.url()));

const pages = readdirSync(site).filter(f => f.endsWith('.html'));
const links = new Set();
const ids = {};
for (const file of pages) {
  for (const width of [360, 390, 768, 820, 1024, 1360, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/${file}`);
    const seen = await page.evaluate(() => {
      const box = e => e.getBoundingClientRect();
      const shown = [...document.querySelectorAll('body *')].filter(e => !e.closest('svg') && box(e).width);
      return {
        past: shown.filter(e => box(e).right > innerWidth + 1 || box(e).left < -1).map(e => e.outerHTML.slice(0, 80)),
        short: shown.filter(e => e.matches('.button, input') && box(e).height < 52).map(e => e.outerHTML.slice(0, 80)),
        links: [...document.links].map(a => a.href),
        ids: [...document.querySelectorAll('[id]')].map(e => e.id),
        headings: document.querySelectorAll('h1').length,
      };
    });
    check(`${file} at ${width}: nothing past the edge`, !seen.past.length, seen.past);
    check(`${file} at ${width}: buttons and fields are at least 52 px tall`, !seen.short.length, seen.short);
    ids[file] = seen.ids;
    seen.links.forEach(l => links.add(l));
    if (width === 360) check(`${file}: one main heading`, seen.headings === 1, seen.headings);
  }
}
const broken = [...links].filter(l => {
  const url = new URL(l);
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  return url.origin !== base || !ids[file] || (url.hash && !ids[file].includes(url.hash.slice(1)));
});
check('every link leads somewhere', links.size > 5 && !broken.length, broken);
check('nothing loads from another site', !outside.length, outside);
check('no missing files', !missing.length, missing);

for (const [file, name, required] of [
  ['index.html', 'ebook', ['name', 'email', 'company']],
  ['book.html', 'call', ['name', 'email', 'company']],
]) {
  await page.goto(`${base}/${file}`);
  const form = await page.evaluate(() => {
    const f = document.forms[0];
    const trap = f.elements[f.getAttribute('netlify-honeypot')];
    return {
      name: f.getAttribute('name'), // f.name is the "name" field
      netlify: f.dataset.netlify,
      method: f.method,
      action: f.getAttribute('action'),
      required: [...f.elements].filter(e => e.required).map(e => e.name),
      trapHidden: !!trap && !trap.offsetParent,
    };
  });
  check(
    `${name} form: set up for Netlify`,
    form.name === name && form.netlify === 'true' && form.method === 'post',
    form
  );
  check(`${name} form: asks for what it needs`, form.required.join() === required.join(), form);
  check(`${name} form: the spam trap is hidden`, form.trapHidden, form);
  check(`${name} form: the thank you page exists`, pages.includes(form.action.slice(1)), form);
}
const config = readFileSync(join(site, 'netlify.toml'), 'utf8');
const launched = pages.every(f => !readFileSync(join(site, f), 'utf8').includes('Your Business Name'));
check('hidden from search while the name is a stand-in', launched || /^\s*X-Robots-Tag = "noindex"/m.test(config));

await browser.close();
server.close();
console.log(fails.length ? `FAILED: ${fails.length}` : 'ALL WEBSITE TESTS PASSED');
process.exit(fails.length ? 1 : 0);
