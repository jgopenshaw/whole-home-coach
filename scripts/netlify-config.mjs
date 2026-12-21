// Netlify build step for the browser apps (field-app/ and leader-console/).
// Copies the site's environment variables into the app's js/config.js at deploy time, so the keys live in
// Netlify (Site configuration > Environment variables) and never in the repository.
// Netlify runs it from the app folder (base directory): node ../scripts/netlify-config.mjs
//   both apps:        SUPABASE_URL, SUPABASE_ANON_KEY
//   leader console:   FIELD_APP_URL (the field app's web address)
// A variable that is not set leaves the file as it is: with none, the app stays in demo mode exactly as before.
// Drag-and-drop uploads skip the build step and keep working as before.
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] || 'js/config.js';
const before = readFileSync(file, 'utf8');
const KEYS = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'FIELD_APP_URL'];
let src = before;
const set = [];
for (const k of KEYS) {
  const v = (process.env[k] || '').trim();
  if (!v) continue;
  // the value goes between single quotes in JavaScript: refuse anything that could break out of them
  if (/['"\\`\n\r<]/.test(v)) {
    console.error(`${k} contains a quote, backslash, line break or "<": check the value in Netlify.`);
    process.exit(1);
  }
  if (k.endsWith('_URL') && !/^https:\/\/[^\s]+$/.test(v)) {
    console.error(`${k} must start with https://`);
    process.exit(1);
  }
  const re = new RegExp(`(\\b${k}:\\s*)'[^']*'`);
  if (!re.test(src)) continue; // this app has no such setting (FIELD_APP_URL is the console's only)
  src = src.replace(re, (_, p) => `${p}'${v}'`);
  set.push(k);
}
if (src !== before) writeFileSync(file, src); // nothing set: the file is not touched at all
const live = /SUPABASE_URL:\s*'https:\/\//.test(src) && /SUPABASE_ANON_KEY:\s*'[^']+'/.test(src);
console.log(
  `${file}: set ${set.join(', ') || 'nothing'}; the app runs in ${live ? 'live mode (Supabase)' : 'demo mode (sample data)'}`
);
