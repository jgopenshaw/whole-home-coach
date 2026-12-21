// Test double for supabase-js in the leader console (lead of Pod A).
window.__sb = { writes: [], calls: [] };
window.supabase = {
  createClient: () => {
    let session = JSON.parse(localStorage.getItem('fake_session') || 'null');
    const me = {
      id: 'm-lead',
      tenant_id: 't1',
      team_id: 'pod-a',
      role: localStorage.getItem('fake_role') || 'lead',
      full_name: 'Lead A',
      email: 'lead.a@x.com',
      user_id: 'u',
    };
    const IID = '5d0c6c0e-1111-4222-8333-944455556666';
    const data = {
      tenants: [{ id: 't1', name: 'Pilot Co', states: ['AZ'] }],
      teams: [{ id: 'pod-a', name: 'Pod A', pod_code: 'ABCD-EFGH-JKLM', tracks: ['tech', 'sales'] }],
      members: [
        me,
        {
          id: 'm-t',
          tenant_id: 't1',
          team_id: 'pod-a',
          role: 'sales',
          full_name: 'Tech A',
          email: 'tech.a@x.com',
          user_id: 'u2',
          active: true,
        },
        {
          id: 'm-n',
          tenant_id: 't1',
          team_id: 'pod-a',
          role: 'tech',
          full_name: 'New Person',
          email: 'new@x.com',
          user_id: null,
          active: true,
        },
      ],
      interaction_list: [
        {
          id: IID,
          employee: 'Tech A',
          member_id: 'm-t',
          customer: 'Alvarez residence',
          track: 'sales',
          status: 'completed',
          outcome: 'Sold today',
          started_at: new Date().toISOString(),
          consent: 'granted',
          recording_status: 'transcribed',
          recording_ms: 3725000,
          score: 84,
        },
        {
          id: 'x2',
          employee: 'New Person',
          member_id: 'm-n',
          customer: 'Patel residence',
          track: 'tech',
          status: 'in_progress',
          started_at: new Date(Date.now() - 3600e3).toISOString(),
          consent: null,
          recording_status: 'uploading',
          recording_ms: null,
          score: null,
        },
      ],
    };
    const bundle = {
      interaction: { id: IID, started_at: new Date().toISOString(), track: 'sales' },
      field_data: { job: { home: 'Alvarez residence' } },
      employee: { id: 'm-t', name: 'Tech A' },
      consent: [
        {
          decision: 'granted',
          method: 'verbal',
          parties: ['Karen', 'Tom'],
          state: 'CA',
          all_party_state: true,
          at: new Date().toISOString(),
        },
        {
          decision: 'granted',
          method: 'verbal_on_recording',
          parties: ['Karen', 'Tom'],
          state: 'CA',
          all_party_state: true,
          at: new Date().toISOString(),
        },
      ],
      recordings: [
        {
          id: 'r1',
          source: 'native_ios',
          duration_ms: 3725000,
          chunks_received: 125,
          chunks_expected: 125,
          status: 'transcribed',
          full_path: 't1/i/r1/full.aac',
          gaps: [{ ms: 40000 }],
          audio_quality: { background_lines: 1, off_topic_lines: 0, speakers: [{ label: '2', role: 'background' }] },
        },
      ],
      transcript: [
        {
          start_ms: 1200,
          speaker: 'employee',
          text: "Just so it's on the recording: you're okay with me recording our visit today?",
          source: 'server_final',
        },
        { start_ms: 5200, speaker: 'customer', text: "Yes, that's fine.", source: 'server_final' },
        {
          start_ms: 9100,
          speaker: 'customer',
          text: 'The upstairs is way too hot and the bills keep going up.',
          tone: 'emphatic',
          source: 'server_final',
        },
        {
          id: 77,
          start_ms: 12000,
          speaker: 'other',
          text: 'Tonight on Channel Five: storms move into the valley',
          source: 'server_final',
          relevance: 'background',
          relevance_by: 'speaker_filter',
        },
      ],
      steps: [
        {
          step_id: 'ss_trust',
          step_title: 'Build trust',
          event: 'entered',
          actor: 'employee',
          at: new Date().toISOString(),
        },
        {
          step_id: 'ss_disc',
          step_title: 'Discovery',
          event: 'missed',
          actor: 'ai',
          detail: { what: 'How long they plan to stay not recorded' },
          at: new Date().toISOString(),
        },
      ],
      checklist: [{ item_id: 'k1', label: 'Asked why today', value: 'done', passed: null }],
      coach: [{ kind: 'leader_message', text: 'Slow down on discovery', at: new Date().toISOString() }],
      scores: [{ scorecard: 'sales_100', total: 84, max: 100, scored_by: 'rule' }],
      notes: [],
    };
    const q = table => {
      let filt = null;
      const o = {
        select() {
          return o;
        },
        eq(k, v) {
          filt = [k, v];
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
        maybeSingle: async () => ({ data: ((window.__rows && window.__rows[table]) || data[table] || [])[0] || null }),
        then(res) {
          let rows = (window.__rows && window.__rows[table]) || data[table] || [];
          if (filt && table === 'interaction_list') rows = rows.filter(r => r[filt[0]] === filt[1]);
          res({ data: rows, error: null });
        },
        insert: async row => {
          window.__sb.writes.push({ table, op: 'insert', row });
          if (table === 'members')
            data.members.push(Object.assign({ id: 'new' + data.members.length, active: true }, row));
          return { error: null };
        },
        upsert: async row => {
          window.__sb.writes.push({ table, op: 'upsert', row });
          return { error: null };
        },
        update: row => ({
          eq: async (k, v) => {
            window.__sb.writes.push({ table, op: 'update', row, k, v });
            const m = (data[table] || []).find(x => x[k] === v);
            if (m) Object.assign(m, row);
            return { error: null };
          },
        }),
      };
      return o;
    };
    return {
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange: () => {},
        signInWithOtp: async () => ({ error: null }),
        verifyOtp: async ({ token }) => {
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
        window.__sb.calls.push([fn, args]);
        if (window.__rpc && window.__rpc[fn]) return window.__rpc[fn](args);
        if (fn === 'my_member') return { data: session ? me : null };
        if (fn === 'interaction_bundle') return { data: bundle };
        return { data: null };
      },
      from: q,
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'data:audio/aac;base64,' } }) }) },
      functions: {
        invoke: async (name, { body }) => {
          window.__sb.calls.push(['fn', name, body]);
          if (window.__fn && window.__fn[name]) return window.__fn[name](body);
          return { data: {}, error: null };
        },
      },
    };
  },
};
