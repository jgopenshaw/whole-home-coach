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
  const KEY_OUT = 'whcoach_outbox_v1', KEY_ME = 'whcoach_me_v1';
  const st = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch (e) { return d } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } } };
  const sb = on ? supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'whcoach_auth' } }) : null;
  let me = st.get(KEY_ME, null), session = null, flushing = false, listeners = [], lastError = '';

  function uuid() { return crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)) }
  function token() { return [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('') }
  function emit() { const s = status(); listeners.forEach(f => { try { f(s) } catch (e) { } }) }
  function onChange(f) { listeners.push(f) }
  function status() { return { on, signedIn: !!(session && me), me, waiting: st.get(KEY_OUT, []).length, error: lastError, online: navigator.onLine !== false } }

  /* ---------- sign-in ---------- */
  async function init() {
    if (!on) return status();
    const { data } = await sb.auth.getSession(); session = data.session;
    sb.auth.onAuthStateChange((_e, s) => { session = s; if (!s) { me = null; st.set(KEY_ME, null) } emit() });
    if (session) await loadMe();
    flush(); setInterval(flush, 8000); window.addEventListener('online', flush);
    emit(); return status();
  }
  async function sendCode(email) {
    const { error } = await sb.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
    if (error) throw new Error(error.message);
  }
  async function verifyCode(email, code) {
    const { data, error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    if (error) throw new Error(error.message === 'Token has expired or is invalid' ? 'That code is wrong or has expired. Ask for a new one.' : error.message);
    session = data.session;
    const m = await loadMe();
    if (!m) { await sb.auth.signOut(); throw new Error('This email is not on a team yet. Ask your pod leader to add it in the console (Team).') }
    emit(); return m;
  }
  async function loadMe() {
    const { data, error } = await sb.rpc('my_member');
    if (error) { lastError = error.message; return me }
    me = data && data.id ? data : null;
    if (me) { const t = await sb.from('tenants').select('id,name,slug,states,ai_tenant_coach,ai_shared_learning').eq('id', me.tenant_id).maybeSingle(); me.tenant = t.data || null;
      if (me.team_id) { const tm = await sb.from('teams').select('id,name,pod_code,tracks').eq('id', me.team_id).maybeSingle(); me.team = tm.data || null;
        // the pod leader's real name, for every place the app says who answers
        try { const ld = await sb.from('members').select('id,full_name').eq('team_id', me.team_id).eq('role', 'lead').eq('active', true).order('created_at').limit(1); me.leader = (ld.data && ld.data[0]) || null } catch (e) { me.leader = null } } }
    st.set(KEY_ME, me); return me;
  }
  async function signOut() { if (sb) await sb.auth.signOut(); me = null; st.set(KEY_ME, null); emit() }

  /* ---------- outbox ----------
     op: {k:'up', t:table, r:row|rows, c:'onConflict cols', ign:true}   upsert (ign = keep the first copy)
         {k:'fn', f:'recording?action=start', b:body}                   edge function call (signed in) */
  function queue(op) {
    const q = st.get(KEY_OUT, []);
    // a newer copy of the same row replaces a waiting older one (never the one being sent right now)
    const i = op.key ? q.findIndex((x, n) => x.key === op.key && (n > 0 || !flushing)) : -1;
    if (i >= 0) q[i] = op; else q.push(op);
    st.set(KEY_OUT, q); setTimeout(flush, 50);
  }
  async function flush() {
    if (!on || flushing || !session || navigator.onLine === false) return;
    flushing = true;
    try {
      while (true) {
        const q = st.get(KEY_OUT, []); if (!q.length) break;
        const op = q[0];
        try { await run(op); lastError = '' }
        catch (e) {
          lastError = String(e.message || e);
          op.n = (op.n || 0) + 1; if (op.n >= 25) e.permanent = true;     // tried for a long time: set aside
          if (!e.permanent) { const q1 = st.get(KEY_OUT, []); if (q1[0]) { q1[0].n = op.n; st.set(KEY_OUT, q1) } }
          // a row the database will never take (bad data, no permission): set it aside, do not block the rest
          if (e.permanent) { const bad = st.get('whcoach_outbox_failed', []); bad.push({ op, error: lastError, at: Date.now() }); st.set('whcoach_outbox_failed', bad.slice(-50)); }
          else break;
        }
        const q2 = st.get(KEY_OUT, []); q2.shift(); st.set(KEY_OUT, q2);
      }
    } finally { flushing = false; emit() }
  }
  async function run(op) {
    if (op.k === 'up') {
      const { error } = await sb.from(op.t).upsert(op.r, { onConflict: op.c, ignoreDuplicates: !!op.ign });
      if (error) { const e = new Error(op.t + ': ' + error.message); e.permanent = /^(22|23|42)/.test(error.code || '') && error.code !== '23503'; throw e }
    } else if (op.k === 'fn') {
      const { data, error } = await sb.functions.invoke(op.f, { body: op.b });
      if (error) { const e = new Error(op.f + ': ' + (error.message || error)); e.permanent = error.context && [400, 403, 404].includes(error.context.status); throw e }
      return data;
    }
  }
  /** Upsert now if possible, else when back online. */
  function put(table, rows, onConflict, ignoreDuplicates, key) { if (!on || !me) return; queue({ k: 'up', t: table, r: rows, c: onConflict, ign: !!ignoreDuplicates, key: key || null }) }
  function call(fn, body) { if (!on || !me) return; queue({ k: 'fn', f: fn, b: body }) }

  /* ---------- reads (console and phone) ---------- */
  function db() { return sb }
  function functionsUrl() { return on ? C.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1' : '' }

  return { on, init, sendCode, verifyCode, signOut, loadMe, me: () => me, status, onChange, put, call, flush, uuid, token, db, functionsUrl };
})();
window.Backend = Backend;
