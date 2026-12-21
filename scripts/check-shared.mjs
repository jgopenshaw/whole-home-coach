// The two browser apps share code by keeping identical copies: every file under field-app/js that also exists
// under leader-console/js must be byte-for-byte the same, except the ones each app has its own version of.
// A copy that drifts makes the two apps quietly behave differently. Run: node scripts/check-shared.mjs
// Fix a failure by copying the file you changed into the other app (cp field-app/js/X leader-console/js/X).
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const OWN = new Set(['app.js', 'config.js']); // each app's own start-up file and settings
const A = 'field-app/js',
  B = 'leader-console/js';
const walk = d =>
  readdirSync(d).flatMap(n => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const bad = [],
  same = [];
for (const f of walk(A)) {
  const rel = relative(A, f),
    g = join(B, rel);
  if (OWN.has(rel) || !existsSync(g)) continue;
  (readFileSync(f).equals(readFileSync(g)) ? same : bad).push(rel);
}
if (bad.length) {
  console.error(
    `These shared files differ between the field app and the leader console:\n${bad.map(r => '  js/' + r).join('\n')}\nCopy the changed one to the other app (cp field-app/js/<file> leader-console/js/<file>).`
  );
  process.exit(1);
}
console.log(`${same.length} shared files are identical in both apps.`);
