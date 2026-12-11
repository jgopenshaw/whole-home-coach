// Test double for supabase-js: records every write so the test can replay them into a real Postgres.
window.__sb = { writes: [], calls: [] };
window.supabase = { createClient: () => {
  let session = JSON.parse(localStorage.getItem('fake_session') || 'null'); const subs = [];
  const me = { id: '00000000-0000-0000-0000-0000000000a2', tenant_id: '11111111-0000-0000-0000-000000000001', team_id: 'aaaaaaaa-0000-0000-0000-00000000000a', role: 'tech', full_name: 'Tech A', email: 'tech.a@x.com', user_id: 'u' };
  const q = (table) => {
    // reads: members gives the pod leader; interactions gives this tech's saved visits (from what the app wrote)
    const read = () => table === 'members' ? [{ id: '00000000-0000-0000-0000-0000000000b1', full_name: (window.__fakeLeader || 'Rosa Diaz') }]
      : table === 'interactions' ? window.__sb.writes.filter(w => w.table === 'interactions').flatMap(w => w.rows).filter(r => r.member_id === undefined || r.member_id === me.id).map(r => ({ id: r.id, external_job_id: r.external_job_id, track: r.track, kind: r.kind, status: r.status, started_at: r.started_at, outcome: r.outcome, location_state: r.location_state, job: (r.field_data || {}).job || null })) : [];
    const o = { _t: table, select() { return o }, eq() { return o }, in() { return o }, order() { return o }, limit() { return o },
      then(res) { res({ data: read(), error: null }) },
      maybeSingle: async () => ({ data: table === 'tenants' ? { id: me.tenant_id, name: 'Pilot Co', states: ['AZ'] } : table === 'teams' ? { id: me.team_id, name: 'Pod A', pod_code: 'TEST-CODE-1234', tracks: ['tech', 'sales'] } : null }),
      upsert: async (rows, opts) => { window.__sb.writes.push({ table, rows: Array.isArray(rows) ? rows : [rows], opts }); return { error: null } } };
    return o;
  };
  return {
    auth: { getSession: async () => ({ data: { session } }), onAuthStateChange: (f) => subs.push(f),
      signInWithOtp: async ({ email }) => { window.__sb.calls.push(['otp', email]); return { error: null } },
      verifyOtp: async ({ token }) => { if (token !== '123456') return { error: { message: 'Token has expired or is invalid' } }; session = { access_token: 't' }; localStorage.setItem('fake_session', JSON.stringify(session)); return { data: { session } } },
      signOut: async () => { session = null; localStorage.removeItem('fake_session') } },
    rpc: async (fn) => fn === 'my_member' ? { data: session ? me : null } : { data: null },
    from: q,
    functions: { invoke: async (name, { body }) => { window.__sb.calls.push(['fn', name, body]); return { data: { recording_id: body.recording_id }, error: null } } },
  };
} };
