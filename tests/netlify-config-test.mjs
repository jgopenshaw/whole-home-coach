// Part 24: the Netlify build step (scripts/netlify-config.mjs), run on copies of both apps.
//  - no variables: config.js is byte-for-byte unchanged (demo mode as today)
//  - with variables: the values land in config.js, which still parses and keeps everything else
//  - FIELD_APP_URL lands in the console only; a value with a quote or a non-https URL stops the build, file untouched
// Run: node tests/netlify-config-test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
const root = resolve(new URL('..', import.meta.url).pathname);
const script = join(root, 'scripts/netlify-config.mjs');
const fails = [];
const ok = (name, c, d) => {
  console.log((c ? 'pass ' : 'FAIL ') + name);
  if (!c) fails.push(name + (d ? ' ' + JSON.stringify(d) : ''));
};
const copy = app => {
  const d = mkdtempSync(join(tmpdir(), 'whc-'));
  cpSync(join(root, app, 'js/config.js'), join(d, 'config.js'));
  return d;
};
const run = (dir, env) =>
  spawnSync('node', [script, 'config.js'], { cwd: dir, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
const parse = file => {
  const ctx = { window: {} };
  vm.runInNewContext(readFileSync(file, 'utf8'), ctx);
  return ctx.window.CONFIG;
};
const URL_ = 'https://abcdefghijkl.supabase.co',
  KEY = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig-PART_24',
  FIELD = 'https://field.example.com';

for (const app of ['field-app', 'leader-console']) {
  const orig = readFileSync(join(root, app, 'js/config.js'), 'utf8');
  // no variables
  let d = copy(app);
  let r = run(d, {});
  ok(
    `${app}: no variables, file unchanged`,
    r.status === 0 && readFileSync(join(d, 'config.js'), 'utf8') === orig,
    r.stderr
  );
  ok(`${app}: no variables, says demo mode`, /demo mode/.test(r.stdout), r.stdout);
  // with variables
  d = copy(app);
  r = run(d, { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: KEY, FIELD_APP_URL: FIELD });
  const c = r.status === 0 ? parse(join(d, 'config.js')) : {};
  const before = parse(join(root, app, 'js/config.js'));
  ok(`${app}: values land and the file still parses`, c.SUPABASE_URL === URL_ && c.SUPABASE_ANON_KEY === KEY, {
    c,
    err: r.stderr,
  });
  ok(`${app}: says live mode`, /live mode/.test(r.stdout), r.stdout);
  ok(
    `${app}: everything else kept`,
    Object.keys(before).every(
      k => ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'FIELD_APP_URL'].includes(k) || c[k] === before[k]
    )
  );
  if (app === 'leader-console') ok('console: FIELD_APP_URL set', c.FIELD_APP_URL === FIELD, c.FIELD_APP_URL);
  else
    ok(
      'field app: has no FIELD_APP_URL, nothing added',
      !('FIELD_APP_URL' in c) && /set SUPABASE_URL, SUPABASE_ANON_KEY;/.test(r.stdout),
      r.stdout
    );
  // one variable only: the other stays as it was
  d = copy(app);
  r = run(d, { SUPABASE_URL: URL_ });
  ok(
    `${app}: one variable, the other left as is`,
    parse(join(d, 'config.js')).SUPABASE_URL === URL_ &&
      parse(join(d, 'config.js')).SUPABASE_ANON_KEY === before.SUPABASE_ANON_KEY &&
      /demo mode/.test(r.stdout)
  );
  // bad values stop the build and leave the file untouched
  for (const [k, v] of [
    ['SUPABASE_ANON_KEY', "abc'; alert(1); '"],
    ['SUPABASE_URL', 'http://plain.example.com'],
    ['SUPABASE_URL', 'https://x.co\nevil'],
  ]) {
    d = copy(app);
    r = run(d, { [k]: v });
    ok(
      `${app}: refuses ${k}=${JSON.stringify(v).slice(0, 24)}`,
      r.status === 1 && readFileSync(join(d, 'config.js'), 'utf8') === orig,
      r.stderr
    );
  }
}
// netlify.toml: valid, runs the script from the app folder
for (const app of ['field-app', 'leader-console']) {
  const t = execFileSync(
    'python3',
    [
      '-c',
      'import tomllib,sys,json;print(json.dumps(tomllib.load(open(sys.argv[1],"rb"))))',
      join(root, app, 'netlify.toml'),
    ],
    { encoding: 'utf8' }
  );
  const b = JSON.parse(t).build;
  ok(
    `${app}/netlify.toml parses, publish "." and runs the script`,
    b.publish === '.' && b.command === 'node ../scripts/netlify-config.mjs'
  );
}
console.log(fails.length ? 'FAILS\n' + fails.join('\n') : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
