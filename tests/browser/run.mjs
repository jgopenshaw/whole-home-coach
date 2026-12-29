// Runs the browser tests: every tests/browser/*-e2e.mjs, plus demo-regression and relay-realtime.
// Needs the field app on :8765 and the leader console on :8766 (python3 -m http.server), Chrome, and Playwright
// installed where the tests import it. In CI the tests are split across machines: SHARD=2/4 runs the second quarter.
// A test that fails is run once more; one that passes the second time is reported as flaky, and still passes.
// Not run here: live-link-weak-signal.mjs (needs an MQTT broker and network throttling; run by hand),
// ui-audit.mjs (a helper the sweeps import).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const EXTRA = ['demo-regression.mjs', 'relay-realtime.mjs'];
const all = readdirSync(dir)
  .filter(f => /-e2e\.mjs$/.test(f) || EXTRA.includes(f))
  .sort();
// seconds each takes, so the shards finish at about the same time (a new test counts as 15)
const SECS = {
  'ui-sweep-e2e.mjs': 122,
  'admin-e2e.mjs': 77,
  'save-queue-e2e.mjs': 58,
  'ai-question-e2e.mjs': 40,
  'buyer-e2e.mjs': 40,
  'data-routing-e2e.mjs': 28,
  'followup-e2e.mjs': 25,
  'visit-questions-e2e.mjs': 40,
  'visit-template-e2e.mjs': 45,
  'turnovers-e2e.mjs': 32,
  'bundles-e2e.mjs': 35,
  'trades-e2e.mjs': 30,
  'turnover-rules-e2e.mjs': 22,
  'app-update-e2e.mjs': 21,
  'battery-setup-e2e.mjs': 20,
  'homehealth-e2e.mjs': 18,
  'real-visits-e2e.mjs': 18,
};
const [k, n] = (process.env.SHARD || '1/1').split('/').map(Number);
const bins = Array.from({ length: n }, () => ({ t: 0, files: [] }));
for (const f of [...all].sort((a, b) => (SECS[b] || 15) - (SECS[a] || 15))) {
  const b = bins.reduce((m, x) => (x.t < m.t ? x : m));
  b.files.push(f);
  b.t += SECS[f] || 15;
}
const mine = process.argv[2] ? all.filter(f => f.includes(process.argv[2])) : bins[k - 1].files;
console.log(`Shard ${k}/${n}: ${mine.length} of ${all.length} browser tests`);
const failed = [],
  flaky = [];
const run = f => spawnSync(process.execPath, [join(dir, f)], { encoding: 'utf8', timeout: 300000, env: process.env });
for (const f of mine) {
  const t0 = Date.now();
  let r = run(f);
  if (r.status !== 0) {
    const again = run(f);
    if (again.status === 0) {
      flaky.push(f);
      r = again;
    } else r = again;
  }
  const ok = r.status === 0,
    s = Math.round((Date.now() - t0) / 1000);
  console.log(
    `${ok ? 'pass' : 'FAIL'}  ${f}  ${s}s${flaky.includes(f) ? '  (failed once, passed on the retry: flaky)' : ''}`
  );
  if (!ok) {
    failed.push(f);
    console.log(
      ((r.stdout || '') + (r.stderr || ''))
        .split('\n')
        .slice(-40)
        .map(l => '      ' + l)
        .join('\n')
    );
  }
}
if (flaky.length) console.log(`::warning::Flaky browser tests (passed on the retry): ${flaky.join(', ')}`);
if (failed.length) {
  console.log(`::error::Browser tests failed: ${failed.join(', ')}`);
  process.exit(1);
}
console.log(`All ${mine.length} browser tests passed.`);
