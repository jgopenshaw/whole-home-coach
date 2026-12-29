/* =========================================================
   Whole-Home Coach: have we been to this home before? (0.52.0; field app only)
   ---------------------------------------------------------
   The next visit to the same home opens its last scorecard (js/scorecard.js) and updates it.
     find    before a new visit starts: the same last name and city, or a job number (database function find_homes).
             It only suggests. The person checks with the homeowner and taps "Yes, this one".
     load    the last scorecard of that home, with its photos, into F.home = {doc, photos: {path: data URL}}
     save    this visit's scorecard, through the save queue, with every other change (js/visit-sync.js calls it)
   Signed in, everything comes from and goes to the company's own database. Demo mode keeps its last few scorecards on
   this device, so a second visit to the same sample home shows them; a signed-in account never sees those.
   ========================================================= */
const HOMES = (() => {
  const KEY = 'whcoach_demo_homes';
  const date = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  let busy = false;

  /* ---------------- before the visit: "Is it this home?" ---------------- */
  /** The visit about to start, while its home is being looked up: {job, last, busy, err, list}. */
  let ask = null;
  async function look() {
    const a = ask;
    Object.assign(a, { busy: true, err: false });
    renderToday();
    try {
      const { data, error } = await Backend.db().rpc('find_homes', {
        p_last: a.job.people,
        p_city: a.job.city,
        p_state: a.job.state,
        p_jobs: [a.job.id, a.last].filter(Boolean),
      });
      if (error) throw error;
      a.list = Array.isArray(data) ? data : [];
    } catch (e) {
      a.err = true;
    }
    if (ask !== a) return; // they went back while it was looking
    a.busy = false;
    if (!a.err && !a.list.length && !a.again) return begin(a.job);
    renderToday();
  }
  /** Starts the visit, after asking about the home when this process has a scorecard. */
  function start(job, lastJob) {
    if (!P.visit) return begin(job);
    ask = { job, last: lastJob || '', list: [] };
    look();
  }
  function begin(job) {
    ask = null;
    beginVisit(job);
  }
  function askHTML() {
    const a = ask;
    if (!a) return '';
    const btn = (act, label, attrs = '', cls = '') =>
      `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${esc(label)}</button>`;
    if (a.busy)
      return `<div class="card nv" id="homeAsk" role="status"><h3>Have we been here before?</h3><p>Looking for this home…</p></div>`;
    if (a.err)
      return `<div class="card nv" id="homeAsk"><h3>Have we been here before?</h3><p>This home can’t be looked up right now. Check your signal and try again, or start without its last scorecard.</p><div class="nv-foot">${btn('homeback', 'Back')}${btn('homelook', 'Try again')}${btn('homenew', 'Start without it')}</div></div>`;
    return `<div class="card nv" id="homeAsk"><h3>${a.list.length ? 'Is it this home?' : 'No home found with that job number'}</h3>${a.list.length ? '<p class="muted">Check with the homeowner before you tap.</p>' : ''}
      ${a.list
        .map(
          (h, i) =>
            `<div class="v-row"><div><b>${esc([[h.name, h.city].filter(Boolean).join(', '), h.job && 'job ' + h.job].filter(Boolean).join(' · '))}</b><small>${esc([h.why, h.at && date(h.at), h.by].filter(Boolean).join(' · '))}</small></div>${btn('homeyes', 'Yes, this one', `data-i="${i}"`)}</div>`
        )
        .join('')}
      <label class="lbl" for="homeJob"><span>Or type the last job number</span><input class="input mono" id="homeJob" maxlength="40" autocomplete="off" value="${esc(a.last)}"></label>
      <div class="nv-foot">${btn('homeback', 'Back')}${btn('homelook', 'Look it up')}${btn('homenew', 'No, it’s our first time here')}</div></div>`;
  }
  Object.assign(ACT, {
    homeback: () => {
      ask = null;
      renderToday();
    },
    homelook: () => {
      const el = document.getElementById('homeJob');
      if (el) {
        ask.last = el.value.trim();
        ask.again = true; // they asked for it: say so when nothing is found
      }
      look();
    },
    homeyes: a => {
      const h = ask.list[+a.dataset.i],
        j = ask.job;
      if (!h) return;
      begin(
        Object.assign(j, {
          customerId: h.ref,
          known: true,
          people: h.name && h.name !== 'Customer' ? h.name : j.people,
          city: j.city || h.city || '',
        })
      );
    },
    homenew: () => {
      const j = ask.job;
      // the same job number was used at another home: this one gets a record of its own
      if (ask.list.some(h => h.ref === j.customerId)) j.customerId += '-' + Math.random().toString(36).slice(2, 8);
      begin(j);
    },
  });

  /* ---------------- on the visit ---------------- */
  const ref = () => String(J().customerId || J().id || '');
  const mine = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '[]') || [];
    } catch (e) {
      return [];
    }
  };
  /** Opens the home's last scorecard, once for each visit. */
  async function load() {
    if (!F.job || F.home || busy) return;
    if (!REAL()) {
      const x = mine().find(h => h.ref === ref() && h.t0 !== F.t0);
      if (F.t0) set({ doc: x ? x.doc : null });
      return;
    }
    if (!F.job.known) return;
    const visit = F;
    busy = true;
    let home;
    try {
      const { data, error } = await Backend.db().rpc('last_scorecard', {
        p_customer_ref: ref(),
        p_exclude: F.iid || null,
      });
      if (error) throw error;
      const doc = (data && data.doc) || null;
      home = { doc, photos: await photos(doc) };
    } catch (e) {
      home = { err: true };
    }
    busy = false;
    if (F !== visit) return;
    set(home);
    persistVisit();
    if (V.view === 'visit') {
      renderField._keep = true;
      renderField();
    }
  }
  /** The photos of a saved scorecard: {path: small data URL}. The ones that don't load are left out. */
  async function photos(doc) {
    const out = {};
    await Promise.all(
      (REAL() ? (doc && doc.areas) || [] : [])
        .filter(x => x.photo)
        .map(async x => {
          const src = await photo(x.photo);
          if (src) out[x.photo] = src;
        })
    );
    return out;
  }
  /** Starts a visit with this scorecard, from a turnover. It works with no signal; the photos follow. */
  async function open(doc) {
    const visit = F;
    set({ doc, photos: {} });
    const l = await photos(doc);
    if (F !== visit || !Object.keys(l).length) return;
    F.home.photos = l;
    persistVisit();
    refresh();
  }
  /** One photo as a small data URL, so the visit still fits on the device. Without it, the area shows a drawing. */
  async function photo(path) {
    try {
      const { data } = await Backend.db().storage.from('media').download(path);
      return data ? await shrinkImage(data, 480) : null;
    } catch (e) {
      return null;
    }
  }
  function set(home) {
    F.home = home;
    // the names of their systems, unless someone already started on them
    const names = (home.doc && home.doc.units) || [],
      s = HH.state();
    if (names.length && s.units.length === 1 && s.units[0].name === 'System 1' && !Object.keys(s.d || {}).length)
      s.units = names
        .slice(0, 8)
        .map((name, i) => (i ? { id: `u${i}${s.units[0].id}`, name } : Object.assign(s.units[0], { name })));
  }

  /* ---------------- saving ---------------- */
  /** Signed in: queues the scorecard when something on it changed. sent: what this visit already queued. */
  function save(sent) {
    const me = Backend.me();
    if (!me || !HOMECARD.on()) return;
    const x = HOMECARD.doc(`${me.tenant_id}/${F.iid}`);
    if (!x) return;
    const now = JSON.stringify(x.doc);
    if (now === sent.sc) return;
    sent.sc = now;
    sent.scPhotos = sent.scPhotos || {};
    for (const [path, src] of Object.entries(x.photos))
      if (!sent.scPhotos[path]) {
        sent.scPhotos[path] = 1;
        Backend.putFile('media', path, src);
      }
    Backend.put('home_scorecards', [{ interaction_id: F.iid, doc: x.doc }], 'interaction_id', false, 'sc:' + F.iid);
  }
  /** Demo mode: the last few scorecards stay on this device, without photos. */
  function keepDemo() {
    if (REAL() || !F.t0 || !P.visit || !HOMECARD.on()) return;
    const x = HOMECARD.doc('');
    if (!x) return;
    const l = mine().filter(h => h.t0 !== F.t0);
    l.unshift({ ref: ref(), t0: F.t0, doc: x.doc });
    try {
      localStorage.setItem(KEY, JSON.stringify(l.slice(0, 6)));
    } catch (e) {}
  }
  return { start, askHTML, asking: () => !!ask, load, open, photos, save, keepDemo };
})();
window.HOMES = HOMES;
