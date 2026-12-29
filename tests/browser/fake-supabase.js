// Test double for supabase-js: records every write so the test can replay them into a real Postgres.
window.__sb = { writes: [], calls: [] };
window.supabase = {
  createClient: () => {
    let session = JSON.parse(localStorage.getItem('fake_session') || 'null');
    const subs = [];
    const me = {
      id: '00000000-0000-0000-0000-0000000000a2',
      tenant_id: '11111111-0000-0000-0000-000000000001',
      team_id: 'aaaaaaaa-0000-0000-0000-00000000000a',
      role: 'tech',
      full_name: 'Tech A',
      email: 'tech.a@x.com',
      user_id: 'u',
    };
    const q = table => {
      // reads: members gives the pod leader; interactions gives this tech's saved visits (from what the app wrote)
      const read = () =>
        table === 'members'
          ? [{ id: '00000000-0000-0000-0000-0000000000b1', full_name: window.__fakeLeader || 'Rosa Diaz' }]
          : table === 'interactions'
            ? window.__sb.writes
                .filter(w => w.table === 'interactions')
                .flatMap(w => w.rows)
                .filter(r => r.member_id === undefined || r.member_id === me.id)
                .map(r => ({
                  id: r.id,
                  external_job_id: r.external_job_id,
                  track: r.track,
                  kind: r.kind,
                  status: r.status,
                  started_at: r.started_at,
                  outcome: r.outcome,
                  location_state: r.location_state,
                  job: (r.field_data || {}).job || null,
                }))
            : [];
      const o = {
        _t: table,
        select() {
          return o;
        },
        eq() {
          return o;
        },
        in() {
          return o;
        },
        gte() {
          return o;
        },
        order() {
          return o;
        },
        limit() {
          return o;
        },
        insert: async rows => {
          window.__sb.writes.push({ table, rows: Array.isArray(rows) ? rows : [rows], insert: true });
          return { data: null, error: null, status: 201 };
        },
        // a test can put rows in window.__rows[table] (e.g. the server's post-call summary)
        then(res) {
          res({ data: (window.__rows && window.__rows[table]) || read(), error: null });
        },
        maybeSingle: async () => ({
          data:
            table === 'tenants'
              ? { id: me.tenant_id, name: 'Pilot Co', states: ['AZ'] }
              : table === 'teams'
                ? { id: me.team_id, name: 'Pod A', pod_code: 'TEST-CODE-1234', tracks: ['tech', 'sales'] }
                : null,
        }),
        // switches for the save-queue test (kept in localStorage so they survive an app restart):
        //   fake_fail = N  next N sends fail like a lost connection;  fake_hang = 1  next send never answers;
        //   fake_refuse = 1  rows with __bad are refused outright (check constraint).  fake_ok logs every request that landed.
        upsert: async (rows, opts) => {
          const R = Array.isArray(rows) ? rows : [rows],
            ls = localStorage;
          ls.setItem('fake_attempts', String(+(ls.getItem('fake_attempts') || 0) + 1));
          const f = +(ls.getItem('fake_fail') || 0);
          if (f > 0) {
            ls.setItem('fake_fail', String(f - 1));
            return {
              data: null,
              error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' },
              status: 0,
            };
          }
          if (ls.getItem('fake_hang')) {
            ls.removeItem('fake_hang');
            return new Promise(() => {});
          }
          if (ls.getItem('fake_refuse') && R.some(r => r && r.__bad))
            return { data: null, error: { message: 'new row violates check constraint', code: '23514' }, status: 400 };
          window.__sb.writes.push({ table, rows: R, opts });
          const log = JSON.parse(ls.getItem('fake_ok') || '[]');
          log.push({ table, n: R.length, rows: R });
          ls.setItem('fake_ok', JSON.stringify(log));
          return { data: null, error: null, status: 201 };
        },
      };
      return o;
    };
    return {
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange: f => subs.push(f),
        signInWithOtp: async ({ email, options }) => {
          window.__sb.calls.push(['otp', email, options || null]);
          return { error: null };
        },
        verifyOtp: async ({ token }) => {
          if (token !== '123456') return { error: { message: 'Token has expired or is invalid' } };
          session = { access_token: 't' };
          localStorage.setItem('fake_session', JSON.stringify(session));
          return { data: { session } };
        },
        signOut: async () => {
          session = null;
          localStorage.removeItem('fake_session');
        },
      },
      rpc: async (fn, args) => {
        window.__sb.calls.push(['rpc', fn, args]);
        if (window.__rpc && window.__rpc[fn]) return window.__rpc[fn](args);
        return fn === 'my_member' ? { data: session ? me : null } : { data: null };
      },
      from: q,
      // photos: uploads land in window.__sb.files; a test puts what can be downloaded in window.__files[path] (a Blob)
      storage: {
        from: bucket => ({
          upload: async (path, blob, opts) => {
            window.__sb.calls.push(['upload', bucket, path, opts]);
            window.__sb.files = window.__sb.files || {};
            if (window.__sb.files[path])
              return { data: null, error: { message: 'The resource already exists', statusCode: '409' } };
            window.__sb.files[path] = { bucket, size: blob.size, type: blob.type };
            return { data: { path }, error: null };
          },
          download: async path => {
            window.__sb.calls.push(['download', bucket, path]);
            const b = (window.__files || {})[path];
            return b
              ? { data: b, error: null }
              : { data: null, error: { message: 'Object not found', statusCode: '404' } };
          },
        }),
      },
      functions: {
        invoke: async (name, { body }) => {
          window.__sb.calls.push(['fn', name, body]);
          if (window.__fn && window.__fn[name]) return window.__fn[name](body);
          return { data: { recording_id: body.recording_id }, error: null };
        },
      },
    };
  },
};
