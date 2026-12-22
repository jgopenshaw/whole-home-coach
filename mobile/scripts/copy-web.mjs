// Copies the field app (../field-app) into www/ for the native build. The field app stays the single source:
// the same files run as the browser app on Netlify and inside the iOS and Android apps.
import { cpSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', '..', 'field-app');
const out = join(here, '..', 'www');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const skip = new Set(['netlify.toml', 'README.md', 'manifest.webmanifest', 'sw.js']);
cpSync(src, out, { recursive: true, filter: p => !skip.has(p.split(/[\\/]/).pop()) });
// mark the build as native so the app uses the native recorder and skips the service worker
const idx = join(out, 'index.html');
writeFileSync(
  idx,
  readFileSync(idx, 'utf8').replace(
    '<script src="js/config.js"></script>',
    '<script>window.POD_NATIVE_BUILD=true</script>\n<script src="js/config.js"></script>'
  )
);
console.log('Copied field app to www/');
