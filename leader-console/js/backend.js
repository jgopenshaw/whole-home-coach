/* =========================================================
   Whole-Home Coach backend link (shared: identical in both apps)
   ---------------------------------------------------------
   Real database and sign-in (Supabase: Postgres + Auth +
   Storage + Realtime). Off until SUPABASE_URL and
   SUPABASE_ANON_KEY are set in js/config.js; the apps then
   run in demo mode exactly as before.

   - Sign-in: email + 6-digit code. The person must already be
     on the company's team list (leader console > Team).
   - Outbox: every write is queued on the device first and sent
     in order when there is signal, so a visit with no signal
     loses nothing. Writes are idempotent (client_ref / ids made
     on the device), so a retry never duplicates a row.
   - Who sees what is decided by the database (Row Level
     Security), never by this file.
   ========================================================= */
const Backend = (() => {
  const C = window.CONFIG || {};
  const on = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase);
  const KEY_OUT = 'whcoach_outbox_v1',
    KEY_ME = 'whcoach_me_v1';
  const st = {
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
  const sb = on
    ? supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'whcoach_auth' },
      })
    : null;
  let me = st.get(KEY_ME, null),
    session = null,
    flushing = false,
    listeners = [],
    lastError = '',
    linkError = '';
  let Q = [],
    ASIDE = [],
    seq = 0,
    storeKind = 'memory',
    storageErr = '',
    backoffMs = 0,
    retryTimer = null,
    ready = null;

  function uuid() {
    return crypto.randomUUID
      ? crypto.randomUUID()
      : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
        );
  }
  function token() {
    return [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function emit() {
    const s = status();
    listeners.forEach(f => {
      try {
        f(s);
      } catch (e) {}
    });
  }
  function onChange(f) {
    listeners.push(f);
  }
  function status() {
    return {
      on,
      signedIn: !!(session && me),
      me,
      waiting: Q.length,
      notSaved: ASIDE.length,
      storageFull: !!storageErr,
      storageError: storageErr,
      store: storeKind,
      error: lastError,
      signInError: linkError,
      online: navigator.onLine !== false,
    };
  }

  /* ---------- sign-in ---------- */
  async function init() {
    if (!on) return status();
    // A sign-in link from the email (Supabase's standard email has a link, not a code) lands here with the session in
    // the address after #: the client reads it while starting. Keep any error it carries, then tidy the address.
    const h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    const fromLink = h.has('access_token') || h.has('error_description');
    if (h.get('error_description'))
      linkError = /expired|invalid/i.test(h.get('error_description'))
        ? 'That sign-in link has expired or was already used. Ask for a new one.'
        : h.get('error_description');
    const { data } = await sb.auth.getSession();
    session = data.session;
    if (fromLink)
      try {
        history.replaceState(null, '', location.pathname + location.search);
      } catch (e) {}
    sb.auth.onAuthStateChange((_e, s) => {
      session = s;
      if (!s) {
        me = null;
        st.set(KEY_ME, null);
      }
      emit();
    });
    if (session) {
      await loadMe();
      if (fromLink && !me) {
        await sb.auth.signOut();
        session = null;
        linkError = 'This email is not on a team yet. Ask your pod leader to add it in the console (Team).';
      }
    }
    await (ready || openQueue());
    flush();
    setInterval(() => {
      if (!retryTimer) flush();
    }, 8000);
    window.addEventListener('online', () => flushNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') flushNow();
    });
    emit();
    return status();
  }
  async function sendCode(email) {
    // the email holds a 6-digit code or, with Supabase's standard email, a sign-in link that opens this same page
    linkError = '';
    const back = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : undefined;
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true, emailRedirectTo: back },
    });
    if (error) throw new Error(error.message);
  }
  async function verifyCode(email, code) {
    const { data, error } = await sb.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: 'email',
    });
    if (error)
      throw new Error(
        error.message === 'Token has expired or is invalid'
          ? 'That code is wrong or has expired. Ask for a new one.'
          : error.message
      );
    session = data.session;
    const m = await loadMe();
    if (!m) {
      await sb.auth.signOut();
      throw new Error('This email is not on a team yet. Ask your pod leader to add it in the console (Team).');
    }
    emit();
    return m;
  }
  async function loadMe() {
    const { data, error } = await sb.rpc('my_member');
    if (error) {
      lastError = error.message;
      return me;
    }
    me = data && data.id ? data : null;
    if (me) {
      const t = await sb
        .from('tenants')
        .select('id,name,slug,states,ai_tenant_coach,ai_shared_learning,question_library,company_profile')
        .eq('id', me.tenant_id)
        .maybeSingle();
      me.tenant = t.data || null;
      if (me.tenant && window.Questions) Questions.applyLibrary(me.tenant.question_library || {}); // the company's question library (upgrade 31)
      // what each question opened on this company's calls (upgrade 33); best effort, never holds up sign-in
      sb.rpc('hh_catalog').then(
        r => {
          if (r && !r.error && r.data && window.HH && HH.useCatalog) HH.useCatalog(r.data);
        },
        () => {}
      ); // the Home Health checks: the company's own, else the platform default (0.34.0)
      sb.rpc('turnover_rules').then(
        r => {
          if (r && !r.error && r.data && window.TurnoverRules) TurnoverRules.useRemote(r.data);
        },
        () => {}
      ); // the age rules and the repair limit (0.47.0); with no signal the last ones kept on the device apply
      if (window.Bundles) Bundles.load(); // the company's projects, prices, free bonuses and rebates (0.48.0)
      if (window.LeadCards) LeadCards.load(); // why homeowners call, for step 1 of the visit (0.50.0)
      sb.rpc('question_yield', { p_days: 180 }).then(
        r => {
          if (r && r.data && window.Questions) {
            window.QYIELD = r.data;
            Questions.applyYield(r.data);
          }
        },
        () => {}
      );
      if (me.team_id) {
        const tm = await sb.from('teams').select('id,name,pod_code,tracks').eq('id', me.team_id).maybeSingle();
        me.team = tm.data || null;
        // the pod leader's real name, for every place the app says who answers
        try {
          const ld = await sb
            .from('members')
            .select('id,full_name')
            .eq('team_id', me.team_id)
            .eq('role', 'lead')
            .eq('active', true)
            .order('created_at')
            .limit(1);
          me.leader = (ld.data && ld.data[0]) || null;
        } catch (e) {
          me.leader = null;
        }
      }
    }
    st.set(KEY_ME, me);
    return me;
  }
  async function signOut() {
    if (sb) await sb.auth.signOut();
    me = null;
    st.set(KEY_ME, null);
    emit();
  }

  /* ---------- outbox (the save queue) ----------
     Every write waits on the device first and is sent in order when there is signal.
     op: {k:'up', t:table, r:row|rows, c:'onConflict cols', ign:true, key}   upsert (ign = keep the first copy)
         {k:'fn', f:'recording?action=start', b:body}                        edge function call (signed in)
         {k:'file', b:'media', p:'folder/name.jpg', d:'data:image/jpeg;…'}   photo upload (the first copy is kept)
     - Kept in IndexedDB (the old localStorage queue is moved over once). localStorage is only a fallback,
       and a storage-full error is shown in Settings, never swallowed.
     - Network errors, timeouts, 5xx, 429 and expired sign-ins are retried with backoff (2 s up to 60 s)
       for as long as it takes. They are never dropped.
     - Every request has a 30-second timeout, so one hung request cannot stall saving.
     - Consecutive upserts to the same table go in one request, newest copy per conflict key.
     - Set aside only rows the database refuses outright, and rows that keep failing with an answered
       server error 20 times. A set-aside row never blocks the rows behind it. Settings lists them
       under "Not saved" with "Try again". */
  const KEY_ASIDE_OLD = 'whcoach_outbox_failed',
    DBN = 'whcoach_outbox',
    TIMEOUT_MS = () => window.WHC_OUTBOX_TIMEOUT_MS || 30000;
  const BACKOFF_MIN = 2000,
    BACKOFF_MAX = 60000,
    ANSWERED_LIMIT = 20,
    BATCH_ROWS = 200;
  const scale = () => window.WHC_OUTBOX_FAST || 1; // tests shorten waits
  let idb = null,
    chain = Promise.resolve();
  function idbReq(r) {
    return new Promise((res, rej) => {
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  function openIdb() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no IndexedDB'));
      const r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('q')) d.createObjectStore('q', { keyPath: 'seq' });
        if (!d.objectStoreNames.contains('aside')) d.createObjectStore('aside', { keyPath: 'seq' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('IndexedDB blocked'));
    });
  }
  function storeFail(e) {
    const full = e && (e.name === 'QuotaExceededError' || /quota|full|space/i.test(String(e.message || e)));
    storageErr = full
      ? 'Phone storage is full. Updates are kept in memory only: free some space and keep the app open until they send.'
      : 'Could not save updates on this phone (' +
        String((e && e.message) || e).slice(0, 80) +
        '). Keep the app open until they send.';
    emit();
  }
  /** Write the change through to storage. Runs in order; errors are shown, never swallowed. */
  function persist(store, kind, item) {
    if (storeKind === 'idb') {
      chain = chain.then(
        () =>
          new Promise(res => {
            let t;
            try {
              t = idb.transaction(store, 'readwrite');
            } catch (e) {
              storeFail(e);
              return res();
            }
            const os = t.objectStore(store);
            try {
              if (kind === 'put') os.put(item);
              else if (kind === 'del') os.delete(item);
              else if (kind === 'clear') os.clear();
            } catch (e) {
              storeFail(e);
              return res();
            }
            // the warning stays until a save to storage works again, or nothing is left that only lives in memory
            t.oncomplete = () => {
              if (storageErr && (kind === 'put' || (!Q.length && !ASIDE.length))) {
                storageErr = '';
                emit();
              }
              res();
            };
            t.onerror = t.onabort = () => {
              storeFail(t.error);
              res();
            };
          })
      );
    } else if (storeKind === 'local') {
      try {
        localStorage.setItem(KEY_OUT, JSON.stringify(Q));
        localStorage.setItem(KEY_ASIDE_OLD + '_v2', JSON.stringify(ASIDE));
        if (storageErr) {
          storageErr = '';
          emit();
        }
      } catch (e) {
        storeFail(e);
      }
    }
    return chain;
  }
  function openQueue() {
    ready = (async () => {
      const mem = Q.slice(),
        memA = ASIDE.slice(); // anything queued before storage opened
      let oldQ = [],
        oldA = [];
      try {
        oldQ = JSON.parse(localStorage.getItem(KEY_OUT) || '[]') || [];
      } catch (e) {}
      try {
        oldA = (JSON.parse(localStorage.getItem(KEY_ASIDE_OLD) || '[]') || []).map(x =>
          Object.assign({}, x.op || x, { err: x.error || '', at: x.at || Date.now() })
        );
      } catch (e) {}
      try {
        idb = await openIdb();
        storeKind = 'idb';
        const q = await idbReq(idb.transaction('q').objectStore('q').getAll());
        const a = await idbReq(idb.transaction('aside').objectStore('aside').getAll());
        Q = q.sort((x, y) => x.seq - y.seq);
        ASIDE = a.sort((x, y) => x.seq - y.seq);
        seq = Math.max(0, ...Q.map(x => x.seq), ...ASIDE.map(x => x.seq));
        // move the old localStorage queue over once (older than anything here)
        if (oldQ.length || oldA.length) {
          oldQ.forEach(op => {
            op.seq = ++seq;
            op.n = 0;
            Q.push(op);
            persist('q', 'put', op);
          });
          oldA.forEach(op => {
            op.seq = ++seq;
            ASIDE.push(op);
            persist('aside', 'put', op);
          });
          await chain;
          if (!storageErr) {
            try {
              localStorage.removeItem(KEY_OUT);
              localStorage.removeItem(KEY_ASIDE_OLD);
            } catch (e) {}
          }
        }
      } catch (e) {
        storeKind = 'local'; // fallback: localStorage, with errors shown
        let q2 = [];
        try {
          q2 = JSON.parse(localStorage.getItem(KEY_ASIDE_OLD + '_v2') || '[]');
        } catch (x) {}
        Q = oldQ.map((op, i) => Object.assign(op, { seq: op.seq || i + 1 }));
        ASIDE = q2.concat(oldA);
        seq = Math.max(0, ...Q.map(x => x.seq || 0), ...ASIDE.map(x => x.seq || 0));
      }
      mem.forEach(op => {
        op.seq = ++seq;
        addToQueue(op);
      });
      memA.forEach(op => {
        op.seq = ++seq;
        ASIDE.push(op);
        persist('aside', 'put', op);
      });
      emit();
    })();
    return ready;
  }
  function addToQueue(op) {
    // a newer copy of the same row replaces a waiting older one (never the one being sent right now)
    const i = op.key ? Q.findIndex(x => x.key === op.key && !x.sending) : -1;
    if (i >= 0) {
      op.seq = Q[i].seq;
      op.n = 0;
      Q[i] = op;
      persist('q', 'put', op);
    } else {
      Q.push(op);
      persist('q', 'put', op);
    }
  }
  function queue(op) {
    op.seq = ++seq;
    op.n = 0;
    op.at = Date.now();
    if (!ready) {
      Q.push(op);
      return;
    } // storage opens at init; these are written then
    addToQueue(op);
    emit();
    setTimeout(flush, 50);
  }
  function removeOps(ops) {
    ops.forEach(op => {
      const i = Q.indexOf(op);
      if (i >= 0) Q.splice(i, 1);
      persist('q', 'del', op.seq);
    });
  }
  function setAside(op, err) {
    removeOps([op]);
    delete op.sending;
    const a = Object.assign({}, op, { err: String(err || '').slice(0, 300), asideAt: Date.now() });
    ASIDE.push(a);
    persist('aside', 'put', a);
    if (op.t !== 'client_errors' && op.t !== 'member_devices')
      report('save_refused', String(err || ''), { table: op.t || null, fn: op.f || null });
  }

  /* ---------- health: the phone reports its own problems and checks in (daily health report) ----------
     Never customer data: error text, codes, ids and versions only. Error text is scrubbed before it is queued:
     email addresses, phone numbers and the row values a database error can echo ("Failing row contains (...)",
     "Key (...)=(...)") are removed, and quoted text is cut. At most 30 reports an hour. */
  function scrub(t) {
    return String(t || '')
      .replace(/Failing row contains \(.*\)/gi, 'Failing row contains (removed)')
      .replace(/Key \(([^)]*)\)=\([^)]*\)/g, 'Key ($1)=(removed)')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '(email)')
      .replace(/\+?\d[\d ().-]{6,}\d/g, '(number)')
      .replace(/"([^"]{25,})"|'([^']{25,})'/g, '"(text)"')
      .slice(0, 500);
  }
  let reportsThisHour = 0,
    hourStart = Date.now();
  function report(kind, message, context) {
    if (!on || !me) return;
    if (Date.now() - hourStart > 3600000) {
      hourStart = Date.now();
      reportsThisHour = 0;
    }
    if (++reportsThisHour > 30) return;
    queue({
      k: 'up',
      t: 'client_errors',
      r: [{ id: uuid(), kind, message: scrub(message), context: context || {}, app_version: C.APP_VERSION || null }],
      c: 'id',
      ign: true,
      key: null,
    });
  }
  function checkIn(device) {
    if (!on || !me) return;
    const d = device || {};
    queue({
      k: 'up',
      t: 'member_devices',
      r: [
        {
          member_id: me.id,
          tenant_id: me.tenant_id,
          app_version: C.APP_VERSION || null,
          platform: d.platform || null,
          model: d.model || null,
          background_ok: d.background_ok == null ? null : !!d.background_ok,
          waiting: Q.filter(o => o.t !== 'member_devices').length,
          refused: ASIDE.length,
          audio_waiting: d.audio_waiting || 0,
          audio_refused: d.audio_refused || 0,
          last_seen: new Date().toISOString(),
        },
      ],
      c: 'member_id',
      ign: false,
      key: 'checkin',
    });
  }

  /* --- which errors are which --- */
  // transient: never dropped, retried with backoff
  function isTransient(e) {
    if (e.timeout || e.network) return true;
    const s = e.status;
    if (s === 0 || (s == null && !e.code)) return true;
    if (s >= 500 || s === 429 || s === 408) return true;
    if (s === 401 || e.expired) return true; // expired sign-in: refresh, then retry
    return false;
  }
  // refused outright: the database will never take this row as it is
  function isRefused(e) {
    if (isTransient(e)) return false;
    const c = String(e.code || '');
    if (c === '23503') return false; // parent row not there yet: answered, counted, retried
    if (/^(22|23|42)/.test(c) || c === 'PGRST204' || c === 'PGRST102') return true;
    return [400, 403, 404, 409, 410, 413, 422].includes(e.status);
  }
  function errOf(error, status, label) {
    const e = new Error(label + ': ' + ((error && (error.message || error.msg)) || error || 'failed'));
    e.code = (error && error.code) || '';
    e.status = status != null ? status : error && error.status;
    if (/jwt expired|invalid jwt|"exp" claim|PGRST30[0-3]/i.test(String(e.message) + e.code)) e.expired = true;
    if (
      /failed to fetch|networkerror|network request failed|load failed|fetch failed|ERR_INTERNET|ERR_NETWORK/i.test(
        e.message
      )
    )
      e.network = true;
    return e;
  }
  function withTimeout(promise, ctrl) {
    let t;
    const ms = TIMEOUT_MS();
    return Promise.race([
      promise,
      new Promise((_, rej) => {
        t = setTimeout(() => {
          try {
            ctrl.abort();
          } catch (x) {}
          const e = new Error('Timed out after ' + Math.round(ms / 1000) + ' s');
          e.timeout = true;
          rej(e);
        }, ms);
      }),
    ]).finally(() => clearTimeout(t));
  }

  /* --- batching: consecutive upserts to the same table, newest copy per conflict key --- */
  function takeBatch() {
    const first = Q[0];
    if (!first || first.k !== 'up' || first.solo) return [first];
    const ops = [first];
    let rows = [].concat(first.r).length;
    for (let i = 1; i < Q.length; i++) {
      const o = Q[i];
      if (o.k !== 'up' || o.solo || o.t !== first.t || o.c !== first.c || !!o.ign !== !!first.ign) break;
      const n = [].concat(o.r).length;
      if (rows + n > BATCH_ROWS) break;
      ops.push(o);
      rows += n;
    }
    return ops;
  }
  function mergeRows(ops) {
    const cols = String(ops[0].c || '')
        .split(',')
        .map(x => x.trim())
        .filter(Boolean),
      byKey = new Map(),
      loose = [];
    ops.forEach(o =>
      [].concat(o.r).forEach(r => {
        // a key column the row leaves out (tenant_id) is filled by the server from the sender, the same for every row here
        if (!cols.length || cols.every(c => r[c] === undefined)) {
          loose.push(r);
          return;
        }
        const k = cols.map(c => (r[c] === undefined ? '~' : JSON.stringify(r[c]))).join('|');
        if (byKey.has(k)) byKey.delete(k); // newest copy wins, at its latest position
        byKey.set(k, r);
      })
    );
    return loose.concat([...byKey.values()]);
  }
  function dataBlob(url) {
    const s = atob(String(url).split(',')[1] || ''),
      b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new Blob([b], { type: 'image/jpeg' });
  }
  async function send(ops) {
    const op = ops[0],
      ctrl = typeof AbortController !== 'undefined' ? new AbortController() : { abort() {}, signal: undefined };
    if (op.k === 'up') {
      const rows = ops.length > 1 ? mergeRows(ops) : op.r;
      let b = sb.from(op.t).upsert(rows, { onConflict: op.c, ignoreDuplicates: !!op.ign });
      if (b && typeof b.abortSignal === 'function' && ctrl.signal) b = b.abortSignal(ctrl.signal);
      let res;
      try {
        res = await withTimeout(Promise.resolve(b), ctrl);
      } catch (e) {
        if (e.timeout) throw e;
        throw Object.assign(errOf(e, 0, op.t), { network: true });
      }
      if (res && res.error) throw errOf(res.error, res.status, op.t);
      return res && res.data;
    }
    if (op.k === 'file') {
      let res;
      try {
        res = await withTimeout(
          sb.storage.from(op.b).upload(op.p, dataBlob(op.d), { contentType: 'image/jpeg', upsert: false }),
          ctrl
        );
      } catch (e) {
        if (e.timeout) throw e;
        throw Object.assign(errOf(e, 0, op.b), { network: true });
      }
      const err = res && res.error,
        st = err ? +(err.statusCode || err.status) || (/fetch|network/i.test(err.message || '') ? 0 : null) : null;
      if (err && st !== 409 && !/already exists/i.test(err.message || '')) throw errOf(err, st, op.b); // sent before: done
      return null;
    }
    if (op.k === 'fn') {
      let res;
      try {
        res = await withTimeout(
          sb.functions.invoke(op.f, ctrl.signal ? { body: op.b, signal: ctrl.signal } : { body: op.b }),
          ctrl
        );
      } catch (e) {
        if (e.timeout) throw e;
        throw Object.assign(errOf(e, 0, op.f), { network: true });
      }
      const { data, error } = res || {};
      if (error) {
        const st =
          error.context && typeof error.context.status === 'number'
            ? error.context.status
            : /FetchError|RelayError/.test(error.name || '')
              ? 0
              : null;
        throw errOf(error, st, op.f);
      }
      return data;
    }
  }
  function scheduleRetry() {
    clearTimeout(retryTimer);
    backoffMs = backoffMs ? Math.min(BACKOFF_MAX, backoffMs * 2) : BACKOFF_MIN;
    const wait = Math.round(backoffMs * (0.85 + Math.random() * 0.3) * scale());
    retryTimer = setTimeout(() => {
      retryTimer = null;
      flush();
    }, wait);
  }
  function flushNow() {
    clearTimeout(retryTimer);
    retryTimer = null;
    backoffMs = 0;
    flush();
  }
  async function flush() {
    if (!on || flushing || !session || navigator.onLine === false || retryTimer) return;
    if (ready) await ready;
    flushing = true;
    try {
      while (Q.length) {
        const ops = takeBatch();
        ops.forEach(o => (o.sending = true));
        try {
          await send(ops);
          lastError = '';
          backoffMs = 0;
          ops.forEach(o => delete o.sending);
          removeOps(ops);
          emit();
        } catch (e) {
          ops.forEach(o => delete o.sending);
          lastError = String(e.message || e);
          if (isTransient(e)) {
            if (e.expired && sb) {
              try {
                await sb.auth.refreshSession();
              } catch (x) {}
            }
            ops.forEach(o => {
              o.tries = (o.tries || 0) + 1;
              persist('q', 'put', o);
            });
            scheduleRetry();
            break;
          }
          if (ops.length > 1) {
            ops.forEach(o => {
              o.solo = true;
              persist('q', 'put', o);
            });
            continue;
          } // find the one row it refuses
          const op = ops[0];
          if (isRefused(e)) {
            setAside(op, lastError);
            emit();
            continue;
          }
          op.n = (op.n || 0) + 1;
          persist('q', 'put', op); // answered server error
          if (op.n >= ANSWERED_LIMIT) {
            setAside(op, lastError + ' (failed ' + op.n + ' times)');
            emit();
            continue;
          }
          scheduleRetry();
          break;
        }
      }
    } finally {
      flushing = false;
      emit();
    }
  }
  /** "Try again" in Settings: put set-aside rows back in the line. */
  function retryNotSaved(seqs) {
    const pick = ASIDE.filter(a => !seqs || seqs.includes(a.seq));
    pick.forEach(a => {
      ASIDE.splice(ASIDE.indexOf(a), 1);
      persist('aside', 'del', a.seq);
      const op = Object.assign({}, a);
      delete op.err;
      delete op.asideAt;
      delete op.solo;
      op.n = 0;
      op.seq = ++seq;
      Q.push(op);
      persist('q', 'put', op);
    });
    emit();
    flushNow();
    return pick.length;
  }
  function notSaved() {
    return ASIDE.map(a => ({
      seq: a.seq,
      what:
        a.k === 'file'
          ? 'A photo for a scorecard'
          : a.k === 'fn'
            ? 'Server call: ' +
              String(a.f).split('?')[0] +
              (/action=([a-z_]+)/.exec(a.f) ? ' (' + /action=([a-z_]+)/.exec(a.f)[1] + ')' : '')
            : 'Table ' + a.t + ': ' + [].concat(a.r).length + ' row' + ([].concat(a.r).length > 1 ? 's' : ''),
      error: a.err || '',
      at: a.asideAt || a.at || 0,
    }));
  }

  /** Upsert now if possible, else when back online. */
  function put(table, rows, onConflict, ignoreDuplicates, key) {
    if (!on || !me) return;
    queue({ k: 'up', t: table, r: rows, c: onConflict, ign: !!ignoreDuplicates, key: key || null });
  }
  function call(fn, body) {
    if (!on || !me) return;
    queue({ k: 'fn', f: fn, b: body });
  }

  /** A photo (a JPEG data URL) for the company's private storage. The key keeps the same photo from waiting twice. */
  function putFile(bucket, path, dataUrl) {
    if (!on || !me) return;
    queue({ k: 'file', b: bucket, p: path, d: dataUrl, key: 'file:' + path });
  }

  /* ---------- reads (console and phone) ---------- */
  function db() {
    return sb;
  }
  function functionsUrl() {
    return on ? C.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1' : '';
  }

  return {
    on,
    init,
    sendCode,
    verifyCode,
    signOut,
    loadMe,
    me: () => me,
    status,
    onChange,
    put,
    putFile,
    call,
    flush: () => {
      flushNow();
      return ready || Promise.resolve();
    },
    uuid,
    token,
    db,
    functionsUrl,
    notSaved,
    retryNotSaved,
    whenStored: () => chain,
    report,
    checkIn,
    scrub,
  };
})();
window.Backend = Backend;
