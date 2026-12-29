/* Whole-Home Coach field app service worker.
   App files: cache first, refreshed in the background, so the app opens with a weak signal.
   Fonts and the speech library (cdn.jsdelivr.net): cached the first time they load, so listening works offline.
   The speech model itself is cached by the speech library (browser cache 'transformers-cache'). process.json and API calls: always network. */
const VERSION = 'whcoach-field-0.53.1';
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'fonts/inter-latin.woff2',
  'fonts/inter-latin-ext.woff2',
  'js/config.js',
  'js/vendor/supabase.js',
  'js/backend.js',
  'js/services.js',
  'js/company-profile.js',
  'js/listen.js',
  'js/recorder.js',
  'js/asr-worker.js',
  'js/relay.js',
  'js/net.js',
  'js/vendor/mqtt.min.js',
  'js/homehealth-checks.js',
  'js/turnover-rules.js',
  'js/trades.js',
  'js/turnover-jobs.js',
  'js/bundles.js',
  'js/lead-cards.js',
  'js/homehealth.js',
  'js/autofill.js',
  'js/scoring.js',
  'js/psychology.js',
  'js/questions-library.js',
  'js/questions-company.js',
  'js/questions-discovery.js',
  'js/questions-practice.js',
  'js/questions-expert.js',
  'js/questions-visit.js',
  'js/questions-written.js',
  'js/questions.js',
  'js/qecard.js',
  'js/buyer.js',
  'js/process-seed.js',
  'js/core.js',
  'js/conversation.js',
  'js/sales.js',
  'js/expert.js',
  'js/visit-template.js',
  'js/table-close.js',
  'js/visitui.js',
  'js/visitask.js',
  'js/scorecard-pdf.js',
  'js/scorecard.js',
  'js/homes.js',
  'js/turnover-send.js',
  'js/turnover-ui.js',
  'js/guidance.js',
  'js/exits.js',
  'js/tenancy.js',
  'js/field.js',
  'js/captures.js',
  'js/prepare.js',
  'js/buyerui.js',
  'js/coaching.js',
  'js/practice.js',
  'js/visit-sync.js',
  'js/followup.js',
  'js/mycalls.js',
  'js/sound.js',
  'js/app-device.js',
  'js/app-live.js',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
];
self.addEventListener('install', e => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches
      .keys()
      .then(ks =>
        Promise.all(
          ks.filter(k => k !== VERSION && k !== 'whcoach-libs' && k !== 'transformers-cache').map(k => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (/\/process(-[a-z]+)?\.json$/.test(url.pathname)) return; // always fresh
    e.respondWith(
      caches.open(VERSION).then(async c => {
        const hit = await c.match(req, { ignoreSearch: true });
        const net = fetch(req)
          .then(r => {
            if (r.ok) c.put(req, r.clone());
            return r;
          })
          .catch(() => hit || c.match('index.html'));
        return hit || net;
      })
    );
  } else if (
    /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) ||
    (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('@huggingface/transformers@'))
  ) {
    e.respondWith(
      caches.open('whcoach-libs').then(async c => {
        const hit = await c.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) c.put(req, r.clone());
        return r;
      })
    );
  }
});
