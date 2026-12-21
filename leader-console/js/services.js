/* =========================================================
   Whole-Home Coach service layer
   ---------------------------------------------------------
   Every call to the outside world goes through this file.
   Today every service runs in MOCK mode: no ServiceTitan,
   no transcription vendor, no AI model and no server.
   When the backend exists, set CONFIG.API_BASE in config.js
   and fill in the `live` branch of each service. The screens
   do not change.

   What is mocked today
   - process      : process definitions live in this browser
                    (localStorage), as a library of templates in two
                    tracks: technicians and sales reps. Publish or switch
                    sends the active template to every phone over the
                    live link (js/relay.js); a deployed ./process.json
                    (./process-sales.json) or an imported file still work.
   - jobs         : today's appointments are sample data.
   - serviceTitan : sync is simulated (progress only, nothing sent).
   - coach        : answers come from scripted examples in the
                    sales lead's style, with confidence scores.
   - transcription: free and real, not mocked: a speech model running
                    on the phone (field app), or the browser's own
                    speech recognition as backup. Demo script for demos.
   - liveFeed     : field app and leader console do not talk to each
                    other yet; the console simulates the pod.
   - tenant       : the customer company (tenant), its business units,
                    teams and roles (js/tenancy.js). Sample data today.

   Multi-tenant rule for the live backend: every API call is scoped to
   ONE tenant, taken from the signed-in user's token on the server. The
   X-Tenant-Id header below is only a hint for logging; the server must
   reject any call where it differs from the token's tenant.
   ========================================================= */
const Services = (() => {
  const C = window.CONFIG || {};
  const live = !!C.API_BASE;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  async function api(path, opts = {}) {
    const tok = store.get('whcoach_auth_token', '');
    const headers = { 'Content-Type': 'application/json', 'X-Tenant-Id': tenant.id() };
    if (tok) headers.Authorization = 'Bearer ' + tok;
    const res = await fetch(C.API_BASE.replace(/\/$/, '') + path, Object.assign({ headers }, opts));
    if (!res.ok) throw new Error(path + ' ' + res.status);
    return res.json();
  }

  /* ---------- Process definitions (pod leader builds, techs and reps run) ----------
     Tracks (js/tenancy.js): 'tech' (technician diagnostic workflows), 'sales' (in-home sales),
     'csr' (inbound calls and booking), 'outbound' (call center lead calls).
     Each track has one active template on the phones. */
  const process = {
    KEY_DRAFT: 'whcoach_process_v1',
    KEY_PUBLISHED: 'whcoach_process_published_v1',
    KEY_PUBLISHED_SALES: 'whcoach_process_published_sales_v1',
    keyFor(track) {
      return !track || track === 'tech'
        ? this.KEY_PUBLISHED
        : track === 'sales'
          ? this.KEY_PUBLISHED_SALES
          : 'whcoach_process_published_' + track + '_v1';
    },
    fileFor(track) {
      return !track || track === 'tech' ? 'process.json' : 'process-' + track + '.json';
    },
    /** Old single draft (before templates); the console moves it into the template library once. */
    loadDraft() {
      return store.get(this.KEY_DRAFT, null);
    },
    saveDraft(p) {
      store.set(this.KEY_DRAFT, p);
      if (live) api('/process/draft', { method: 'PUT', body: JSON.stringify(p) }).catch(() => {});
    },
    /** Published version the field app runs for a track. Order: server; else the newest of deployed process.json
        (process-sales.json) and the last one received (live link from the console, or an imported file); else built-in. */
    async getPublished(track) {
      track = track || 'tech';
      // Real backend: the active version for this track (the pod's own first, else the company's)
      if (window.Backend && Backend.status().signedIn) {
        try {
          const me = Backend.me();
          const { data } = await Backend.db()
            .from('process_versions')
            .select('id, definition, version, published_at, team_id')
            .eq('track', track)
            .eq('is_active', true);
          const row =
            (data || []).find(r => r.team_id && r.team_id === me.team_id) || (data || []).find(r => !r.team_id);
          if (row && row.definition && row.definition.steps) {
            const p = Object.assign({}, row.definition, { track, publishedAt: row.published_at, dbVersionId: row.id });
            store.set(this.keyFor(track), Object.assign({}, p, { via: 'server' }));
            return { p, source: 'company database' };
          }
        } catch (e) {}
      }
      if (live) {
        try {
          const p = await api('/process/published?track=' + track);
          store.set(this.keyFor(track), p);
          return { p, source: 'server' };
        } catch (e) {}
      }
      let file = null;
      try {
        const r = await fetch(this.fileFor(track), { cache: 'no-store' });
        if (r.ok) {
          const p = await r.json();
          if (p && p.steps && (p.track || 'tech') === track) file = p;
        }
      } catch (e) {}
      const imp = store.get(this.keyFor(track), null);
      const got = imp && imp.steps ? imp : null;
      if (got && (!file || this.newer(got, file)))
        return { p: got, source: got.via === 'live' ? 'console (live link)' : 'imported file' };
      if (file) return { p: file, source: this.fileFor(track) };
      return { p: null, source: 'built-in template' };
    },
    /** True if process a was published after process b. */
    newer(a, b) {
      const ta = Date.parse(a.publishedAt || 0) || 0,
        tb = Date.parse(b.publishedAt || 0) || 0;
      return ta !== tb ? ta > tb : (a.version || 0) > (b.version || 0);
    },
    importPublished(p, via) {
      if (!p || !Array.isArray(p.steps)) throw new Error('Not a Whole-Home Coach process file');
      store.set(this.keyFor(p.track || 'tech'), Object.assign({}, p, { via: via || 'file' }));
    },
    currentPublished(track) {
      return store.get(this.keyFor(track || 'tech'), null);
    },
    clearImported(track) {
      try {
        localStorage.removeItem(this.keyFor(track || 'tech'));
      } catch (e) {}
    },
    /** Publish a template as the active one for its track. */
    async publish(p) {
      const track = p.track || 'tech';
      const out = Object.assign({}, p, { track, publishedAt: new Date().toISOString() });
      if (live) {
        await api('/process/publish', { method: 'POST', body: JSON.stringify(out) });
        store.set(this.keyFor(track), out);
        return { delivered: 'server', process: out };
      }
      store.set(this.keyFor(track), out);
      // Real backend: save it as a new version; phones load it at their next visit even if the live link is down
      let saved = false;
      if (window.Backend && Backend.status().signedIn) {
        const me = Backend.me();
        const r = await Backend.db().rpc('publish_process', {
          p_client_ref: String(p.id || track),
          p_track: track,
          p_name: p.name || track,
          p_definition: out,
          p_team: me.team_id || null,
        });
        if (r.error) throw new Error('Could not save the process: ' + r.error.message);
        saved = true;
      }
      // Live link to the phones (js/relay.js): every phone with this pod code gets it within seconds, also later if offline now.
      if (window.Relay && Relay.connected() && (await Relay.send('process/' + track, out, true))) {
        if (track === 'tech') Relay.send('process', out, true); // field apps older than 0.4 listen here
        return { delivered: 'phones', process: out };
      }
      if (saved) return { delivered: 'server', process: out };
      download(this.fileFor(track), JSON.stringify(out, null, 2));
      return { delivered: 'file', process: out };
    },
    /** Send the active templates again (console start-up), so phones that missed them catch up. Same publishedAt: phones ignore repeats. */
    resend() {
      if (!window.Relay || !Relay.connected()) return;
      for (const t of typeof TRACK_IDS !== 'undefined' ? TRACK_IDS : ['tech', 'sales']) {
        const p = this.currentPublished(t);
        if (p && p.publishedAt) {
          Relay.send('process/' + t, p, true);
          if (t === 'tech') Relay.send('process', p, true);
        }
      }
    },
  };

  /* ---------- Process templates (console library) ----------
     {list:[process...], active:{tech:id, sales:id}, editing:id}. Each process carries id, track, name, version, steps. */
  const templates = {
    KEY: 'whcoach_templates_v1',
    load() {
      return store.get(this.KEY, null);
    },
    save(lib) {
      store.set(this.KEY, lib);
      if (live) api('/process/templates', { method: 'PUT', body: JSON.stringify(lib) }).catch(() => {});
    },
  };

  /* ---------- Appointments ---------- */
  const SAMPLE_JOBS = [
    {
      id: 'st-48213',
      time: '2:00 PM',
      home: 'Alvarez residence',
      people: 'Karen and Tom Alvarez (example)',
      address: '4120 E. Example Rd, Phoenix',
      booked: '$79 tune-up special',
      heat: 'Warm lead',
      demo: true,
      leadNote:
        "Older system, they said the bill jumped this summer and upstairs runs hot. Run the full process and photo everything. Ask Coach anything. I'm watching.",
    },
    {
      id: 'st-48230',
      time: '4:30 PM',
      home: 'Patel residence',
      people: 'Nina Patel (example)',
      address: '88 W. Sample Ave, Mesa',
      booked: 'No-cool call, upstairs unit',
      heat: 'Hot lead',
      leadNote: 'Second call this month on the same unit. Check the capacitor and the drain first and photo both.',
    },
    {
      id: 'st-48241',
      time: '9:00 AM',
      home: 'Greene residence',
      people: 'Sam Greene (example)',
      address: '17 N. Placeholder St, Tempe',
      booked: 'Tomorrow · fall furnace tune-up',
      heat: 'Cold lead',
      leadNote: 'Comfort Club member. Keep it short, they are happy with us.',
    },
    // sales rep track appointments
    {
      id: 'st-48255',
      track: 'sales',
      time: '11:00 AM',
      home: 'Alvarez residence',
      people: 'Karen and Tom Alvarez (example)',
      address: '4120 E. Example Rd, Phoenix',
      booked: 'Comfort consult: replacement options',
      heat: 'Hot lead',
      demo: true,
      leadNote:
        "Dylan's tune-up found a 14-year-old system, high static and a hot upstairs. Tom works from home and may join by phone. Run the 7 steps; I'm watching.",
    },
    {
      id: 'st-48262',
      track: 'sales',
      time: '3:30 PM',
      home: 'Kim residence',
      people: 'Grace Kim (example)',
      address: '902 S. Sample Ln, Chandler',
      booked: 'Comfort consult: second opinion on a replacement quote',
      heat: 'Warm lead',
      leadNote:
        'Has a quote from another company already. Do not compete on price: discovery first, then value and protection.',
    },
    // CSR track: inbound calls in the queue
    {
      id: 'cl-7101',
      track: 'csr',
      time: 'Now',
      home: 'Inbound call: Lopez',
      people: 'Maria Lopez (example)',
      address: '(555) 010-0142 · Gilbert',
      booked: 'No cool, upstairs unit',
      heat: 'Hot lead',
      leadNote: 'Existing customer, two kids at home. Safety screen first, then book the earliest slot.',
    },
    {
      id: 'cl-7102',
      track: 'csr',
      time: 'Queue',
      home: 'Inbound call: Nguyen',
      people: 'Tran Nguyen (example)',
      address: '(555) 010-0177 · Scottsdale',
      booked: 'Wants a replacement quote',
      heat: 'Warm lead',
      leadNote: 'Came from the fall mailer. Book with both decision-makers home.',
    },
    // Outbound track: call center leads from the campaign
    {
      id: 'ob-9201',
      track: 'outbound',
      time: 'Next dial',
      home: 'Lead: Ortiz household',
      people: 'Luis Ortiz (example)',
      address: '(555) 010-0190 · Mesa · web form, consent on file',
      booked: 'Campaign: fall comfort check',
      heat: 'Warm lead',
      leadNote: 'Asked about replacement options on the web form. Qualify, then offer two times.',
    },
    {
      id: 'ob-9202',
      track: 'outbound',
      time: 'Callback 3 PM',
      home: 'Lead: Baker household',
      people: 'Jen Baker (example)',
      address: '(555) 010-0113 · Tempe · callback requested',
      booked: 'Campaign: fall comfort check',
      heat: 'Cold lead',
      leadNote: 'Asked for a callback after 3 PM. Be brief and respect a no.',
    },
  ];
  const jobs = {
    /** Today's appointments (or call queue) for a track. */
    async today(track) {
      if (live) return api('/jobs/today' + (track ? '?track=' + track : ''));
      await sleep(150);
      return SAMPLE_JOBS.filter(j => !track || (j.track || 'tech') === track);
    },
    byId(id) {
      return SAMPLE_JOBS.find(j => j.id === id) || SAMPLE_JOBS[0];
    },
  };

  /* ---------- ServiceTitan ---------- */
  const serviceTitan = {
    /** payload: {jobId, items:[{t,d}], record}. onStep(i) after each item. */
    async syncVisit(payload, onStep) {
      if (live) {
        const r = await api('/servicetitan/visit', { method: 'POST', body: JSON.stringify(payload) });
        payload.items.forEach((_, i) => onStep && onStep(i + 1));
        return r;
      }
      for (let i = 0; i < payload.items.length; i++) {
        await sleep(550);
        onStep && onStep(i + 1);
      }
      const hist = store.get('whcoach_visits', []);
      hist.unshift({
        at: new Date().toISOString(),
        jobId: payload.jobId,
        summary: payload.summary,
        outcome: payload.outcome,
      });
      store.set('whcoach_visits', hist.slice(0, 50));
      return { simulated: true };
    },
    history() {
      return store.get('whcoach_visits', []);
    },
  };

  /* ---------- AI coach ---------- */
  const coach = {
    /**
     * Answer a tech's question. Resolves to
     *  {kind:'ai', text, conf, src}  or
     *  {kind:'escalate', reason, safety, leadReply: Promise<{text, discount?}>}
     * `script` is the scripted example that matches (mock mode only).
     */
    async answer({ text, step, script, lead }) {
      if (live) return api('/coach/answer', { method: 'POST', body: JSON.stringify({ text, step }) });
      await sleep(900);
      if (script && script.a && !script.esc) return { kind: 'ai', text: script.a, conf: script.conf, src: script.src };
      return {
        kind: 'escalate',
        safety: !!(script && script.safety),
        reason: script ? script.esc : 'Confidence below the floor (38%). Nothing similar in approved sources',
        leadReply: sleep(2400).then(() => ({
          text: script
            ? script.lead
            : 'Give me two minutes. Keep going with the checks and do not quote anything on this yet.',
          discount: script && script.discount,
        })),
      };
    },
  };

  /* ---------- Transcription ----------
     Two free engines, chosen in the field app's Settings:
     - 'device': open Moonshine speech model running on the phone itself
                 (field app js/listen.js). Private, offline, no fees.
     - 'apple' : the browser's built-in speech recognition. On iPhone this
                 sends audio to Apple's speech service. Backup only.
     Both give text only (no speaker labels). Mode 'mic' means one of the two. */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const transcription = {
    browserSupported: !!SR,
    deviceSupported() {
      return !!(window.Listen && Listen.supported());
    },
    mode() {
      return store.get('whcoach_listen_mode', 'demo');
    },
    setMode(m) {
      store.set('whcoach_listen_mode', m);
    },
    engine() {
      const e = store.get('whcoach_listen_engine', 'device');
      return e === 'apple' && SR ? 'apple' : this.deviceSupported() ? 'device' : SR ? 'apple' : 'device';
    },
    setEngine(e) {
      store.set('whcoach_listen_engine', e);
    },
    _rec: null,
    _on: false,
    _live: null,
    /** Start the chosen engine. onLine({text, final, tone?}); onState(state, extra). */
    start(onLine, onState, opts) {
      this.stop();
      // native app: always the on-device model, fed by the native recorder
      if (opts && opts.external && window.Listen) {
        this._live = 'device';
        Listen.start(onLine, onState, opts);
        return true;
      }
      if (this.engine() === 'device' && this.deviceSupported()) {
        this._live = 'device';
        Listen.start(onLine, onState);
        return true;
      }
      this._live = 'apple';
      return this.startMic(onLine, onState);
    },
    stop() {
      if (this._live === 'device' && window.Listen) Listen.stop();
      this.stopMic();
      this._live = null;
    },
    /** Browser speech recognition on this device. onLine({text, final}) */
    startMic(onLine, onState) {
      if (!SR) {
        onState && onState('unsupported');
        return false;
      }
      this.stopMic();
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = 'en-US';
      let lastHeard = Date.now();
      rec.onresult = e => {
        lastHeard = Date.now();
        for (let i = e.resultIndex; i < e.results.length; i++)
          if (e.results[i].isFinal) {
            const t = e.results[i][0].transcript.trim();
            if (t) onLine({ text: t, final: true });
          }
      };
      rec.onerror = e => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        onState && onState('error: ' + e.error);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this._on = false;
      };
      // Safari stops after each phrase or goes quiet without saying so: restart after a short pause.
      rec.onend = () => {
        if (this._on)
          setTimeout(() => {
            if (this._on && this._rec === rec) {
              try {
                rec.start();
              } catch (x) {}
            }
          }, 250);
        else onState && onState('stopped');
      };
      this._watch = setInterval(() => {
        if (this._on && Date.now() - lastHeard > 45000) {
          lastHeard = Date.now();
          try {
            rec.abort();
          } catch (x) {}
        }
      }, 5000);
      this._rec = rec;
      this._on = true;
      try {
        rec.start();
        onState && onState('listening');
      } catch (x) {
        onState && onState('error');
      }
      return true;
    },
    stopMic() {
      this._on = false;
      clearInterval(this._watch);
      if (this._rec) {
        try {
          this._rec.stop();
        } catch (e) {}
        this._rec = null;
      }
    },
  };

  /* ---------- Tenant (customer company), teams and roles: js/tenancy.js ---------- */
  const tenant = {
    current() {
      const t = store.get('whcoach_tenant', null);
      return t && t.id
        ? t
        : typeof TENANT_DEMO !== 'undefined'
          ? TENANT_DEMO
          : { id: 'tn_demo', name: 'Demo Home Services', units: [] };
    },
    id() {
      return this.current().id;
    },
    /** Live: the server returns the tenant of the signed-in user; the browser never chooses it. */
    async load() {
      if (live) {
        try {
          const t = await api('/tenant');
          store.set('whcoach_tenant', t);
          return t;
        } catch (e) {}
      }
      return this.current();
    },
  };

  /* ---------- Live feed (field app -> leader console) ---------- */
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('whcoach-live') : null;
  const liveFeed = {
    /** Field app calls this whenever the visit changes. Mock: only reaches a console open on the same site and browser. */
    publish(snapshot) {
      if (live) {
        api('/live/visit', { method: 'POST', body: JSON.stringify(snapshot) }).catch(() => {});
      } else if (bc) bc.postMessage(snapshot);
    },
    subscribe(cb) {
      if (bc) bc.onmessage = e => cb(e.data);
    },
  };

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  return {
    mode: live ? 'live' : 'mock',
    tenant,
    process,
    templates,
    jobs,
    serviceTitan,
    coach,
    transcription,
    liveFeed,
    store,
    download,
  };
})();
