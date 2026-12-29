// UI sweep (demo mode): every screen of both apps at iPad and laptop sizes.
// On each screen it checks:
//   covered  - a visible button or field whose middle is covered by something else (overlap)
//   offscreen - a button or field running past the right edge, or the page scrolling sideways
//   clipped  - a button whose words are cut off
//   dead     - a button whose data-act has no handler
//   small    - a button under 24 px tall on an iPad (hard to tap)
// With --clicks it also presses every kind of safe button (up to 3 of each per screen) on every console screen and iPad
// step, and fails on any page error (about 20 minutes). "Changed nothing" in the report is for reading, not a failure:
// many of those buttons were already selected.
// Usage: node tests/browser/ui-sweep-e2e.mjs [--clicks | --clicks-only] [--field-only]   (layout alone: about 8 minutes)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { AUDIT } from './ui-audit.mjs';
mkdirSync('/tmp/shots/sweep', { recursive: true });
const FIELD = 'http://localhost:8765/',
  CON = 'http://localhost:8766/';
const LAYOUT_ONLY = !process.argv.includes('--clicks') && !process.argv.includes('--clicks-only'),
  CLICKS_ONLY = process.argv.includes('--clicks-only'),
  FIELD_ONLY = process.argv.includes('--field-only');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const findings = [],
  errors = [],
  clicks = { pressed: 0, quiet: [] };
const add = (where, kind, detail) => {
  const k = where + '|' + kind + '|' + detail;
  if (!findings.some(f => f.k === k)) findings.push({ k, where, kind, detail });
};

async function open(url, size) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: size.width < 1100 });
  await ctx.route(/emqx|hivemq|fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${url} ${size.width}x${size.height}: ${String(e).slice(0, 300)}`));
  page.on('dialog', d => d.dismiss());
  await page.goto(url);
  await page.waitForTimeout(900);
  return page;
}

async function audit(page, where, small) {
  const res = await page.evaluate(AUDIT, small).catch(e => [['error', String(e).slice(0, 200)]]);
  for (const [kind, detail] of res) add(where, kind, detail);
}

// ---------- console screens ----------
const CON_VIEWS = [
  'monitor',
  'visits',
  'scoreboard',
  'team',
  'builder',
  'dash',
  'insights',
  'coaching',
  'settings',
  'admin',
];
async function consoleScreens(page, tag, small) {
  for (const v of CON_VIEWS) {
    await page.click(`#tab-${v}`).catch(() =>
      page.evaluate(v => {
        V.view = v;
        render();
      }, v)
    );
    await page.waitForTimeout(450);
    await audit(page, `console ${tag} ${v}`, small);
    await page.screenshot({ path: `/tmp/shots/sweep/con-${tag}-${v}.png` });
  }
  // a visit page
  await page.click('#tab-visits');
  await page.waitForTimeout(300);
  const vid = await page.evaluate(() => {
    const a = document.querySelector('[data-act=recopen]');
    return a ? a.dataset.act : null;
  });
  if (vid) {
    await page.click(`[data-act=${vid}] >> nth=0`);
    await page.waitForTimeout(700);
    await audit(page, `console ${tag} visit page`, small);
    await page.screenshot({ path: `/tmp/shots/sweep/con-${tag}-visitpage.png` });
  } else add(`console ${tag} visits`, 'note', 'no visit link found to open');
  // admin sub-tabs and sections
  await page.click('#tab-admin');
  await page.waitForTimeout(300);
  for (const t of ['company', 'checks', 'turnover', 'values', 'questions', 'pricing']) {
    await page.click(`[data-act=admtab][data-v=${t}]`).catch(() => {});
    await page.waitForTimeout(300);
    await audit(page, `console ${tag} admin/${t}`, small);
  }
  await page.click('[data-act=admtab][data-v=checks]').catch(() => {});
  await page.waitForTimeout(200);
  for (const s of ['air', 'wh', 'water', 'ins', 'load', 'elec']) {
    await page.click(`[data-act=admsec][data-v=${s}]`).catch(() => {});
    await page.waitForTimeout(200);
    await page.click('[data-act=admsel] >> nth=0').catch(() => {});
    await page.waitForTimeout(150);
    await audit(page, `console ${tag} admin/checks/${s}`, small);
  }
  await page.click('[data-act=admscope][data-v=platform]').catch(() => {});
  await page.waitForTimeout(200);
  await audit(page, `console ${tag} admin platform`, small);
  await page.click('[data-act=admscope][data-v=company]').catch(() => {});
  // builder: every step of each template
  await page.click('#tab-builder');
  await page.waitForTimeout(400);
  const nsteps = await page.evaluate(() => (typeof B !== 'undefined' && B.steps ? B.steps.length : 0));
  for (let i = 0; i < nsteps; i++) {
    await page.evaluate(i => {
      V.sel = B.steps[i].id;
      renderBuilder();
    }, i);
    await page.waitForTimeout(120);
    await audit(page, `console ${tag} builder step ${i + 1}`, small);
  }
}

// ---------- field app screens ----------
async function fieldScreens(page, tag, track) {
  await page.evaluate(t => {
    localStorage.setItem('whcoach_role', JSON.stringify(t));
  }, track);
  await page.reload();
  await page.waitForTimeout(900);
  for (const v of ['today', 'calls', 'coaching', 'settings']) {
    await page.click(`[data-act=tab][data-v=${v}]`).catch(() => {});
    await page.waitForTimeout(400);
    await audit(page, `iPad ${tag} ${track} ${v}`, true);
    await page.screenshot({ path: `/tmp/shots/sweep/ipad-${tag}-${track}-${v}.png` });
  }
  await page.click('[data-act=tab][data-v=today]');
  await page.waitForTimeout(300);
  await page.click('[data-act=openjob] >> nth=0');
  await page.waitForTimeout(400);
  await audit(page, `iPad ${tag} ${track} job`, true);
  await page.click('[data-act=start]').catch(() => {});
  await page.waitForTimeout(600);
  const n = await page.evaluate(() => visibleSteps().length);
  for (let i = 0; i < n; i++) {
    await page.evaluate(i => {
      F.idx = i;
      renderField();
    }, i);
    await page.waitForTimeout(250);
    const name = await page.evaluate(() => {
      const s = visibleSteps()[F.idx];
      return (s && (s.name || s.hh || s.id)) || '';
    });
    await audit(page, `iPad ${tag} ${track} step ${i + 1} ${name}`, true);
    if (tag === 'portrait')
      await page.screenshot({ path: `/tmp/shots/sweep/ipad-${track}-step${String(i + 1).padStart(2, '0')}.png` });
  }
}

const SIZES = {
  portrait: { width: 820, height: 1180 },
  landscape: { width: 1180, height: 820 },
  mini: { width: 744, height: 1133 },
  laptop: { width: 1366, height: 768 },
  small: { width: 1280, height: 720 },
};

for (const tag of FIELD_ONLY || CLICKS_ONLY ? [] : ['laptop', 'small', 'landscape', 'portrait']) {
  const p = await open(CON, SIZES[tag]);
  await consoleScreens(p, tag, tag !== 'laptop' && tag !== 'small');
  await p.context().close();
}
for (const tag of CLICKS_ONLY ? [] : ['portrait', 'landscape', 'mini'])
  for (const track of ['tech', 'sales']) {
    const p = await open(FIELD, SIZES[tag]);
    await fieldScreens(p, tag, track);
    await p.context().close();
  }

// ---------- press every safe button ----------
const SKIP =
  /^(view|tab|signout|logout|reset|restore|del|delete|admdel|admreset|demo-reset|clear|install|tplDel|tdel|wipe|forget|purge|importfile|download|export|print|mail|sms|call|copy|share)$/i;
async function pressAll(page, where, back) {
  if (process.env.SWEEP_LOG) console.error('pressing', where);
  const acts = await page.evaluate(() =>
    [...document.querySelectorAll('[data-act]')]
      .filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden' && !el.disabled;
      })
      .map((el, i) => ({ i, act: el.dataset.act, sig: el.outerHTML.slice(0, 160) }))
  );
  const done = new Set(),
    per = {};
  for (const a of acts) {
    if (SKIP.test(a.act) || /delete|remove|reset|sign out/i.test(a.sig) || done.has(a.act + a.sig)) continue;
    if ((per[a.act] = (per[a.act] || 0) + 1) > 3) continue; // each kind of button up to 3 times per screen
    done.add(a.act + a.sig);
    await back();
    const before = await page.evaluate(
      () => document.body.innerHTML.length + '|' + location.hash + '|' + (typeof V !== 'undefined' ? V.view : '')
    );
    const n0 = errors.length;
    const el = page.locator(`[data-act="${a.act}"]`).filter({ has: page.locator(':scope') });
    const target = page.locator('[data-act]').nth(a.i);
    try {
      await target.click({ timeout: 800, trial: false });
    } catch (e) {
      continue;
    }
    await page.waitForTimeout(140);
    clicks.pressed++;
    const after = await page.evaluate(
      () => document.body.innerHTML.length + '|' + location.hash + '|' + (typeof V !== 'undefined' ? V.view : '')
    );
    if (errors.length > n0) add(where, 'error on press', `[${a.act}] ${errors.at(-1)}`);
    if (before === after) clicks.quiet.push(`${where}: [${a.act}] ${a.sig.replace(/\s+/g, ' ').slice(0, 110)}`);
  }
}
if (!LAYOUT_ONLY) {
  const c = await open(CON, SIZES.laptop);
  for (const v of CON_VIEWS) {
    const back = async () => {
      await c.evaluate(() => {
        document.querySelectorAll('.modal,.sheet,dialog[open]').forEach(m => m.remove && 0);
      });
      await c.click(`#tab-${v}`).catch(() => {});
      await c.waitForTimeout(150);
    };
    await back();
    await pressAll(c, `console ${v}`, back);
  }
  await c.context().close();
  for (const track of ['tech', 'sales']) {
    const f = await open(FIELD, SIZES.portrait);
    await f.evaluate(t => localStorage.setItem('whcoach_role', JSON.stringify(t)), track);
    await f.reload();
    await f.waitForTimeout(900);
    await f.click('[data-act=openjob] >> nth=0');
    await f.click('[data-act=start]').catch(() => {});
    await f.waitForTimeout(500);
    const n = await f.evaluate(() => visibleSteps().length);
    for (let i = 0; i < n; i++) {
      const back = async () => {
        await f.evaluate(i => {
          if (typeof F !== 'undefined' && F.job) {
            F.screen = 'step';
            F.idx = i;
            V.view = 'visit';
            render();
          }
        }, i);
        await f.waitForTimeout(120);
      };
      await back();
      await pressAll(f, `iPad ${track} step ${i + 1}`, back);
    }
    for (const v of ['today', 'calls', 'coaching', 'settings']) {
      const back = async () => {
        await f.evaluate(v => {
          V.view = v;
          render();
        }, v);
        await f.waitForTimeout(120);
      };
      await back();
      await pressAll(f, `iPad ${track} ${v}`, back);
    }
    await f.context().close();
  }
}

const byKind = {};
for (const f of findings) (byKind[f.kind] = byKind[f.kind] || []).push(`${f.where}: ${f.detail}`);
writeFileSync('/tmp/sweep-report.json', JSON.stringify({ byKind, errors, clicks }, null, 1));
for (const [k, list] of Object.entries(byKind))
  console.log(`\n== ${k} (${list.length})\n` + list.slice(0, 60).join('\n'));
console.log(`\n== page errors (${errors.length})\n` + [...new Set(errors)].slice(0, 30).join('\n'));
console.log(
  `\npressed ${clicks.pressed} buttons; ${clicks.quiet.length} changed nothing on screen (see /tmp/sweep-report.json)`
);
const bad =
  (byKind.covered || []).length +
  (byKind.offscreen || []).length +
  (byKind.clipped || []).length +
  (byKind.dead || []).length +
  (byKind['error on press'] || []).length +
  errors.length;
console.log(bad ? `FAILS: ${bad}` : 'ALL PASS');
await browser.close();
process.exit(bad ? 1 : 0);
