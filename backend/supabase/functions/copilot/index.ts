// Whole-Home Coach: coach drafts with leader approval (Supabase Edge Function "copilot", upgrade 19)
// ---------------------------------------------------------------------------------
//   POST ?action=draft  body {question, step?, interaction_id?, track?, tech_name?, recent?: [{from,text}], heard?: [{from,text}]}
//        Signed in as a pod lead, manager or admin (the live monitor). Writes one draft for the question a
//        tech is waiting on and saves it in copilot_drafts. Nothing is sent to the tech: the leader taps
//        Send (or edits, or writes their own) in the console, which records the outcome (rpc copilot_record).
//        -> {ok, status: 'drafted' | 'safety' | 'off' | 'refused' | 'failed', id?, draft?, topic?, confidence?, check_first?, reason?}
//   GET  ?action=health -> {ok, ai}
// Safety questions are never drafted (status 'safety'). Discounts, prices outside the price book and promises are
// flagged check_first ("Check before sending"). Drafts are not exported to the AI learning store.
// Secrets: ANTHROPIC_API_KEY (without it: status 'off', and the console hides the draft). COPILOT_MODEL (optional, default Sonnet 5.5).
// A company with tenants.outside_ai = false gets status 'blocked': its questions never go to Claude (the console stays quiet).

import { buyerOfData } from '../_shared/buyer.ts';
import { mergeAI, platformAI } from '../_shared/platform.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { COPILOT_MODEL, draftAnswer, isSafety, type Edit, type Msg, type Reply } from './draft.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const AI_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const action =
    new URL(req.url).searchParams.get('action') ||
    (req.method === 'POST'
      ? String(
          (
            await req
              .clone()
              .json()
              .catch(() => ({}))
          ).action || ''
        )
      : '');
  try {
    if (action === 'draft' && req.method === 'POST') return await draft(req);
    if (action === 'health') return json({ ok: true, ai: AI_KEY ? COPILOT_MODEL : 'off' });
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

const str = (v: unknown, n: number) =>
  String(v ?? '')
    .trim()
    .slice(0, n);
const msgs = (v: unknown, n: number): Msg[] =>
  (Array.isArray(v) ? v : [])
    .slice(-n)
    .map(m => ({ from: str((m as Msg)?.from, 30), text: str((m as Msg)?.text, 400) }))
    .filter(m => m.text);

async function draft(req: Request) {
  const b = await req.json().catch(() => ({}));
  const question = str(b.question, 800);
  if (!question) return json({ error: 'question required' }, 400);
  const iid = /^[0-9a-f-]{36}$/i.test(String(b.interaction_id || '')) ? String(b.interaction_id) : null;

  // who is asking: a signed-in leader (copilot_context returns null for anyone else)
  const user = createClient(URL_, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ error: 'sign in first' }, 401);
  const { data: ctx, error } = await admin.rpc('copilot_context', {
    p_user: u.user.id,
    p_interaction: iid,
    p_track: str(b.track, 20) || null,
  });
  if (error) return json({ error: error.message }, 500);
  if (!ctx) return json({ error: 'only pod leaders, managers and admins get coach drafts' }, 403);

  // safety questions always go to the leader in person: no draft
  if (isSafety(question)) return json({ ok: true, status: 'safety' });
  if (!AI_KEY) return json({ ok: true, status: 'off' });

  const L = ctx.leader as { id: string; name: string; team_id: string | null; tenant_id: string };
  // a company that does not allow outside AI never has its questions sent to Claude (unreadable = not allowed)
  const { data: ten } = await admin
    .from('tenants')
    .select('outside_ai, ai_principles, ai_company_facts, ai_avoid_phrases, company_profile')
    .eq('id', L.tenant_id)
    .maybeSingle();
  if (!ten || ten.outside_ai === false) return json({ ok: true, status: 'blocked' });
  const interaction = ctx.interaction as { id: string; team_id: string | null } | null;
  const ex = (ctx.examples || {}) as { replies?: Reply[]; edits?: Edit[] };
  const step = str(b.step, 200) || null;
  const t0 = Date.now();
  try {
    const r = await draftAnswer(
      {
        company: ctx.company || 'the company',
        leaderName: L.name || 'the leader',
        techName: str(b.tech_name, 80) || 'the tech',
        track: ctx.track || 'tech',
        question,
        step,
        process: ctx.process || null,
        recent: msgs(b.recent, 8),
        heard: msgs(b.heard, 12),
        replies: ex.replies || [],
        edits: ex.edits || [],
        ...mergeAI(ten, await platformAI(admin)),
        buyer: buyerOfData(b.buyer && typeof b.buyer === 'object' ? (b.buyer as Record<string, unknown>) : null),
      },
      AI_KEY
    );
    const run = await admin
      .from('model_runs')
      .insert({
        tenant_id: L.tenant_id,
        interaction_id: interaction?.id || null,
        task: 'coach_answer',
        model: r.model,
        input_ref: {
          examples: (ex.replies || []).length,
          edits: (ex.edits || []).length,
          step,
          has_process: !!ctx.process,
        },
        output: r.draft
          ? { topic: r.draft.topic, confidence: r.draft.confidence, check_first: r.draft.check_first }
          : { refused: true },
        latency_ms: Date.now() - t0,
        cost_usd: r.costUsd,
        ok: !!r.draft,
        error: r.refused ? 'refused' : null,
      })
      .select('id')
      .single();
    if (!r.draft) return json({ ok: true, status: 'refused' });
    const d = r.draft;
    const ins = await admin
      .from('copilot_drafts')
      .insert({
        tenant_id: L.tenant_id,
        team_id: interaction?.team_id ?? L.team_id,
        leader_id: L.id,
        interaction_id: interaction?.id || null,
        employee_name: str(b.tech_name, 80) || null,
        question,
        step,
        topic: d.topic,
        draft: d.answer,
        confidence: d.confidence / 100,
        check_first: d.check_first,
        reason: d.reason,
        model: r.model,
        model_run_id: run.data?.id || null,
      })
      .select('id')
      .single();
    if (ins.error) throw new Error(ins.error.message);
    return json({
      ok: true,
      status: 'drafted',
      id: ins.data.id,
      draft: d.answer,
      topic: d.topic,
      confidence: d.confidence,
      check_first: d.check_first,
      reason: d.reason,
    });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error('copilot', msg);
    await admin.from('model_runs').insert({
      tenant_id: L.tenant_id,
      interaction_id: interaction?.id || null,
      task: 'coach_answer',
      model: COPILOT_MODEL,
      latency_ms: Date.now() - t0,
      ok: false,
      error: msg.slice(0, 500),
    });
    return json({ ok: false, status: 'failed', error: msg });
  }
}
