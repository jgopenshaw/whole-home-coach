// Whole-Home Coach: score a visit again from its full recording (Supabase Edge Function "rescore", upgrade 12).
// POST { interaction_id }
//   - by the server (Authorization: Bearer <service role key>): the recording function after each full transcript
//   - by the visit's own employee (their sign-in): the phone, when it finishes a visit
//   - by a pod leader, manager or admin who can see the visit: "Score again" in the console
// It scores with the same rules the apps use (rules.gen.ts, generated from their shared files) and saves:
//   scores (scored_by 'transcript'): tech_visit or sales_100, compliance, talk_time
//   priorities (source 'transcript'): the customer's top priorities with the moments they said them
//   engine_questions: clean copies of the AI questions the rep asked, checked again (no customer words)
//   model_runs: one row per run (task 'rescore')
// Only the server writes transcript scores (database trigger): whoever asks, the scoring itself runs here.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { scoreVisit } from './score.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const RULES_VERSION = 'rules-v1';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const id = String(b.interaction_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'interaction_id is required' }, 400);
    const auth = req.headers.get('Authorization') || '';
    if (auth !== 'Bearer ' + SERVICE) {
      const db = createClient(URL_, ANON, {
        auth: { persistSession: false },
        global: { headers: { Authorization: auth } },
      });
      const { data: u } = await db.auth.getUser();
      if (!u?.user) return json({ error: 'sign in first' }, 401);
      // Row Level Security decides whether this person can see the visit at all
      const { data: inter } = await db.from('interactions').select('id, member_id').eq('id', id).maybeSingle();
      if (!inter) return json({ error: 'visit not found' }, 404);
      const { data: me } = await db.rpc('my_member');
      const leader = me && ['lead', 'manager', 'admin'].includes(me.role);
      if (!leader && !(me && me.id === inter.member_id))
        return json({ error: "only the visit's employee or a leader can ask for a new score" }, 403);
    }
    return json(await rescore(id));
  } catch (e) {
    console.error('rescore', e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

export async function rescore(id: string) {
  const t0 = Date.now();
  const { data: inp, error } = await admin.rpc('rescore_input', { p_id: id });
  if (error) throw new Error('rescore_input: ' + error.message);
  if (!inp) return { ok: false, error: 'visit not found' };
  const it = inp.interaction;
  // the company's own questions, so a rep who asks one gets credit and it earns its place (the learning loop)
  const { data: ten } = await admin.from('tenants').select('question_library').eq('id', it.tenant_id).maybeSingle();
  const out = scoreVisit({ ...inp, library: ten?.question_library });
  if (out.scores.length) {
    const rows = out.scores.map(s => ({
      ...s,
      interaction_id: id,
      tenant_id: it.tenant_id,
      member_id: it.member_id,
      scored_by: 'transcript',
    }));
    const { error: se } = await admin.from('scores').upsert(rows, { onConflict: 'interaction_id,scorecard,scored_by' });
    if (se) throw new Error('scores: ' + se.message);
  }
  // each run replaces the earlier transcript priorities for this visit only
  await admin.from('priorities').delete().eq('interaction_id', id).eq('source', 'transcript');
  if (out.priorities.length) {
    const { error: pe } = await admin
      .from('priorities')
      .insert(out.priorities.map(p => ({ ...p, interaction_id: id, tenant_id: it.tenant_id, source: 'transcript' })));
    if (pe) throw new Error('priorities: ' + pe.message);
  }
  // the learning loop (upgrade 33): each run replaces this visit's question uses
  await admin.from('question_uses').delete().eq('interaction_id', id);
  if (out.uses.length) {
    const { error: ue } = await admin
      .from('question_uses')
      .insert(out.uses.map(u => ({ ...u, interaction_id: id, tenant_id: it.tenant_id })));
    if (ue) console.error('question_uses', ue.message); // learning is best effort: the scores above are saved
  }
  // the AI questions the rep asked, for the company's review list; the database keeps none without consent or outside AI
  const { error: we } = await admin.rpc('save_engine_questions', { p_id: id, p_rows: out.written });
  if (we) console.error('engine_questions', we.message); // best effort, as above
  await admin.from('model_runs').insert({
    tenant_id: it.tenant_id,
    interaction_id: id,
    task: 'rescore',
    model: RULES_VERSION,
    input_ref: { lines: out.summary.lines, all_lines: out.summary.all_lines, has_process: out.summary.has_process },
    output: {
      total: out.summary.total,
      tier: out.summary.tier,
      scorecards: out.scores.map(s => s.scorecard),
      priorities: out.priorities.length,
      fired: out.summary.fired,
      question_uses: out.uses.length,
    },
    latency_ms: Date.now() - t0,
    cost_usd: 0,
  });
  return {
    ok: true,
    total: out.summary.total,
    tier: out.summary.tier,
    scorecards: out.scores.map(s => s.scorecard),
    priorities: out.priorities.length,
  };
}
