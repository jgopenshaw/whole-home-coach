// Whole-Home Coach: post-call summary and follow-up draft (Supabase Edge Function "followup")
// ---------------------------------------------------------------------------------
//   POST {action:'summarize', interaction_id, force?}   (the action may also be given as ?action=)
//        - from the recording function, right after the full transcript is saved (service key)
//        - from the phone when the visit is finished (signed in: the employee who owns the visit)
//        - from the console's "Write it again" (signed in: a leader who can see the visit)
//        If the visit's recording is still uploading or being transcribed, it waits (the recording
//        function calls again when the full transcript is ready), unless force is set. A summary written
//        from the phone's live text is written again from the full recording when that arrives.
//        -> {ok, status: 'done' | 'waiting' | 'off' | 'refused'}
//   POST {action:'sweep'}   every 10 minutes (service key, .github/workflows/sweep-recordings.yml):
//        writes the summary for finished visits that still have none (no recording, or a try failed).
//        At most 4 per run; gives up on a visit after 3 failed tries.
//
// Saves to public.insights (source 'ai'): kind 'summary' (for the employee and the pod leader) and kind
// 'communication' (the follow-up text and email the employee sends from their own phone). A follow-up
// already sent is kept as sent. The server never sends anything to the customer. insights are never
// exported to the AI learning store.
// With the summary it also writes the post-call review (analyze.ts, Claude Haiku, Part 20): customer priorities,
// objections, buying signals, follow-up actions, a marketing profile without names, risks, steps not covered,
// and on sales calls the 100-point scorecard. Saved to priorities, insights (with a "v" key), step_events
// (missed, actor ai, post_call) and scores (sales_100, scored_by ai), replacing only earlier AI rows.
// Only priorities, steps and scores reach the AI learning store (insights never do).
// Secrets: ANTHROPIC_API_KEY (without it: status 'off', nothing written, nothing breaks). SUMMARY_MODEL, ANALYSIS_MODEL (optional).
// Then the follow-up email (email.ts, Claude Sonnet, Part 21), built on the summary and the review, with notes for
// the employee. Skipped once the follow-up was sent; if it fails the summary's shorter email stays.
// Every writing or judging AI here gets the company's guiding principles (_shared/principles.ts).
// A company with tenants.outside_ai = false never has its data sent to Claude: status 'blocked'.

import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { firstName, summarize, SUMMARY_MODEL, wordsOf, type Line, type VisitInput } from './summary.ts';
import { analyze, ANALYSIS_MODEL, SALES_SCORECARD, stepsOf, tierOf } from './analyze.ts';
import { composeEmail, EMAIL_MODEL, type ReviewPart, type SummaryPart } from './email.ts';
import { DEFAULT_PRINCIPLES } from '../_shared/principles.ts';
import { mergeAI, platformAI } from '../_shared/platform.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const AI_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const DG_KEY = Deno.env.get('DEEPGRAM_API_KEY') || '';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const b = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const action = new URL(req.url).searchParams.get('action') || String(b.action || '');
  try {
    if (action === 'summarize' && req.method === 'POST') return await summarizeReq(req, b);
    if (action === 'sweep' && req.method === 'POST') return await sweep(req);
    if (action === 'health') return json(await health(req));
    // the built-in guiding principles, for the console's editor (company configuration, no customer data)
    if (action === 'principles') {
      const p = await platformAI(admin);
      return json({
        ok: true,
        default: p.principles || DEFAULT_PRINCIPLES,
        builtin: DEFAULT_PRINCIPLES,
        platform: p.principles,
        platform_avoid: p.avoid,
      });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

/** Is AI on? For a signed-in employee, "off" also when their company does not allow outside AI (the phone hides the card). */
async function health(req: Request) {
  let on = !!AI_KEY;
  if (on && (req.headers.get('Authorization') || '').startsWith('Bearer ') && !isService(req)) {
    try {
      const { data: u } = await userClient(req).auth.getUser();
      if (u?.user) {
        const { data: m } = await admin
          .from('members')
          .select('tenant_id')
          .eq('user_id', u.user.id)
          .eq('active', true)
          .maybeSingle();
        const { data: t } = m
          ? await admin.from('tenants').select('outside_ai').eq('id', m.tenant_id).maybeSingle()
          : { data: null };
        if (!t || t.outside_ai === false) on = false;
      }
    } catch (_) {
      /* unknown: keep the plain answer */
    }
  }
  return {
    ok: true,
    ai: on ? SUMMARY_MODEL : 'off',
    review: on ? ANALYSIS_MODEL : 'off',
    email: on ? EMAIL_MODEL : 'off',
  };
}
const isService = (req: Request) => (req.headers.get('Authorization') || '') === 'Bearer ' + SERVICE;
function userClient(req: Request): SupabaseClient {
  return createClient(URL_, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
}

// deno-lint-ignore no-explicit-any
async function summarizeReq(req: Request, b: any) {
  const iid = String(b.interaction_id || '');
  if (!/^[0-9a-f-]{36}$/i.test(iid)) return json({ error: 'interaction_id required' }, 400);
  if (!isService(req)) {
    // Row Level Security decides: the employee who owns the visit, or a leader who can see it
    const db = userClient(req);
    const { data: u } = await db.auth.getUser();
    if (!u?.user) return json({ error: 'sign in first' }, 401);
    const { data: seen } = await db.from('interactions').select('id').eq('id', iid).maybeSingle();
    if (!seen) return json({ error: 'not found' }, 404);
  }
  if (!AI_KEY) return json({ ok: true, status: 'off' });
  if (!b.force && (await transcriptPending(iid))) return json({ ok: true, status: 'waiting' });
  const [sum, review] = await Promise.all([writeSummary(iid), writeReview(iid)]);
  const email = sum.status === 'done' ? await writeEmail(iid) : { status: 'skipped' }; // builds on both
  return json({ ...sum, review: review.status, email: email.status });
}

/** A recording that is still on its way to a full transcript: wait for it, the recording function calls back. */
async function transcriptPending(iid: string): Promise<boolean> {
  if (!DG_KEY) return false;
  const { data } = await admin.from('recordings').select('status').eq('interaction_id', iid);
  return (data || []).some(r => ['recording', 'uploading', 'uploaded', 'processing'].includes(r.status));
}

export async function writeSummary(iid: string): Promise<{ ok: boolean; status: string; error?: string }> {
  const { data: i } = await admin
    .from('interactions')
    .select('id, tenant_id, member_id, customer_id, track, outcome, sold_amount, started_at, field_data')
    .eq('id', iid)
    .maybeSingle();
  if (!i) return { ok: false, status: 'missing' };
  const [ten, mem, cust, chk, opts, pri, tx, prev] = await Promise.all([
    admin
      .from('tenants')
      .select('name, outside_ai, ai_principles, ai_company_facts, ai_avoid_phrases, company_profile')
      .eq('id', i.tenant_id)
      .maybeSingle(),
    admin.from('members').select('full_name').eq('id', i.member_id).maybeSingle(),
    i.customer_id
      ? admin.from('customers').select('name').eq('id', i.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('checklist_results')
      .select('label, item_id, kind, value, passed, unit')
      .eq('interaction_id', iid)
      .order('id'),
    admin.from('options').select('title, price, chosen').eq('interaction_id', iid).order('position'),
    admin.from('priorities').select('topic, rank, source').eq('interaction_id', iid).order('rank'),
    admin
      .from('transcript_segments')
      .select('source, start_ms, speaker, text, tone, relevance')
      .eq('interaction_id', iid)
      .order('start_ms')
      .limit(20000),
    admin
      .from('insights')
      .select('id, payload')
      .eq('interaction_id', iid)
      .eq('kind', 'communication')
      .eq('source', 'ai'),
  ]);
  if (!ten.data || ten.data.outside_ai === false) return { ok: true, status: 'blocked' }; // company does not allow outside AI (or unreadable)
  // best transcript: the full one after the call, else the server's live text, else the phone's
  const all = (tx.data || []) as (Line & { source: string; relevance?: string })[];
  const src = ['server_final', 'manual', 'server_live', 'device_live'].find(s => all.some(l => l.source === s)) || null;
  const lines = all.filter(l => l.source === src && (!l.relevance || l.relevance === 'conversation'));
  // one priority list: the transcript's when there is one, else the phone's
  const pr = (pri.data || []) as { topic: string; rank: number | null; source: string }[];
  const prSrc = ['transcript', 'ai', 'rule', 'employee'].find(s => pr.some(p => p.source === s));
  const input: VisitInput = {
    company: ten.data?.name || 'the company',
    employee: mem.data?.full_name || 'the technician',
    track: i.track,
    visitType: (i.field_data?.job?.booked as string) || null,
    outcome: i.outcome,
    soldAmount: i.sold_amount,
    customerFirst: firstName(cust.data?.name),
    startedAt: i.started_at,
    checklist: chk.data || [],
    options: opts.data || [],
    priorities: pr.filter(p => p.source === prSrc),
    transcript: lines,
    words: wordsOf(i.field_data),
    transcriptSource:
      src === 'server_final' ? 'full recording' : src === 'device_live' ? "phone's live text, may have gaps" : src,
    ...mergeAI(ten.data, await platformAI(admin)),
  };
  const t0 = Date.now();
  try {
    const r = await summarize(input, AI_KEY);
    await admin.from('model_runs').insert({
      tenant_id: i.tenant_id,
      interaction_id: iid,
      task: 'post_call_summary',
      model: r.model,
      input_ref: {
        transcript_source: src,
        lines: lines.length,
        checklist: input.checklist.length,
        options: input.options.length,
      },
      output: r.summary
        ? { findings: r.summary.findings.length, safety_flags: r.summary.safety_flags.length }
        : { refused: true },
      latency_ms: Date.now() - t0,
      cost_usd: r.costUsd,
      ok: !!r.summary,
      error: r.refused ? 'refused' : null,
    });
    if (!r.summary) return { ok: true, status: 'refused' };
    const s = r.summary,
      at = new Date().toISOString();
    const sentAlready = ((prev.data || []) as { payload: { status?: string } }[]).some(
      x => x.payload?.status === 'sent'
    );
    await admin.from('insights').delete().eq('interaction_id', iid).eq('source', 'ai').eq('kind', 'summary');
    const rows: Record<string, unknown>[] = [
      {
        tenant_id: i.tenant_id,
        interaction_id: iid,
        kind: 'summary',
        source: 'ai',
        payload: {
          headline: s.headline,
          cares_about: s.cares_about,
          findings: s.findings,
          options_shown: s.options_shown,
          decision: s.decision,
          next_step: s.next_step,
          safety_flags: s.safety_flags,
          transcript_source: src,
          model: r.model,
          at,
        },
      },
    ];
    if (!sentAlready) {
      // a follow-up the employee already sent stays as it was sent
      await admin.from('insights').delete().eq('interaction_id', iid).eq('source', 'ai').eq('kind', 'communication');
      rows.push({
        tenant_id: i.tenant_id,
        interaction_id: iid,
        kind: 'communication',
        source: 'ai',
        payload: {
          purpose: 'followup',
          status: 'draft',
          text: s.followup_text,
          email_subject: s.followup_email_subject,
          email_body: s.followup_email_body,
          to_first_name: input.customerFirst,
          model: r.model,
          at,
        },
      });
    }
    const ins = await admin.from('insights').insert(rows);
    if (ins.error) throw new Error(ins.error.message);
    await admin.from('events').insert({
      tenant_id: i.tenant_id,
      type: 'summary.ready',
      entity: 'interactions',
      entity_id: iid,
      interaction_id: iid,
      payload: { safety_flags: s.safety_flags.length, transcript_source: src, followup_kept: sentAlready },
    });
    return { ok: true, status: 'done' };
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error('summary', iid, msg);
    await admin.from('model_runs').insert({
      tenant_id: i.tenant_id,
      interaction_id: iid,
      task: 'post_call_summary',
      model: SUMMARY_MODEL,
      latency_ms: Date.now() - t0,
      ok: false,
      error: msg.slice(0, 500),
    });
    return { ok: false, status: 'failed', error: msg };
  }
}

async function sweep(req: Request) {
  if (!isService(req)) return json({ error: 'not allowed' }, 403);
  if (!AI_KEY) return json({ ok: true, status: 'off', done: [] });
  const { data, error } = await admin.rpc('followup_due', { p_limit: 4 });
  if (error) return json({ error: error.message }, 500);
  const done: { id: string; status: string }[] = [];
  for (const r of (data || []) as { interaction_id: string }[]) {
    if (!DG_KEY || !(await transcriptPending(r.interaction_id))) {
      const [sum, review] = await Promise.all([writeSummary(r.interaction_id), writeReview(r.interaction_id)]);
      const email = sum.status === 'done' ? await writeEmail(r.interaction_id) : { status: 'skipped' };
      done.push({
        id: r.interaction_id,
        status: sum.status + ' / review ' + review.status + ' / email ' + email.status,
      });
    }
  }
  return json({ ok: true, done });
}

// ---------- post-call review (Claude Haiku, analyze.ts, Part 20) ----------
const REVIEW_KINDS = ['objection', 'buying_signal', 'followup_action', 'marketing_segment', 'risk', 'buyer_read'];

export async function writeReview(iid: string): Promise<{ ok: boolean; status: string; error?: string }> {
  const { data: i } = await admin
    .from('interactions')
    .select(
      'id, tenant_id, member_id, customer_id, track, outcome, sold_amount, started_at, field_data, process_version_id'
    )
    .eq('id', iid)
    .maybeSingle();
  if (!i) return { ok: false, status: 'missing' };
  const [ten, mem, cust, chk, opts, pri, tx, pv] = await Promise.all([
    admin
      .from('tenants')
      .select('name, outside_ai, ai_principles, ai_company_facts, ai_avoid_phrases, company_profile')
      .eq('id', i.tenant_id)
      .maybeSingle(),
    admin.from('members').select('full_name').eq('id', i.member_id).maybeSingle(),
    i.customer_id
      ? admin.from('customers').select('name').eq('id', i.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('checklist_results')
      .select('label, item_id, kind, value, passed, unit')
      .eq('interaction_id', iid)
      .order('id'),
    admin.from('options').select('title, price, chosen').eq('interaction_id', iid).order('position'),
    admin.from('priorities').select('topic, rank').eq('interaction_id', iid).neq('source', 'ai').order('rank'),
    admin
      .from('transcript_segments')
      .select('source, start_ms, speaker, text, tone, relevance')
      .eq('interaction_id', iid)
      .order('start_ms')
      .limit(20000),
    i.process_version_id
      ? admin.from('process_versions').select('definition').eq('id', i.process_version_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!ten.data || ten.data.outside_ai === false) return { ok: true, status: 'blocked' };
  const all = (tx.data || []) as (Line & { source: string; relevance?: string })[];
  const src = ['server_final', 'manual', 'server_live', 'device_live'].find(s => all.some(l => l.source === s)) || null;
  const lines = all.filter(l => l.source === src && (!l.relevance || l.relevance === 'conversation'));
  if (lines.length < 4) return { ok: true, status: 'no_transcript' }; // nothing to review from
  const data = ((i.field_data || {}) as { data?: Record<string, unknown> }).data || {};
  const steps = stepsOf(pv.data?.definition, data);
  const t0 = Date.now();
  try {
    const r = await analyze(
      {
        company: ten.data?.name || 'the company',
        employee: mem.data?.full_name || 'the technician',
        track: i.track,
        visitType: (i.field_data as { job?: { booked?: string } } | null)?.job?.booked || null,
        outcome: i.outcome,
        soldAmount: i.sold_amount,
        customerFirst: firstName(cust.data?.name),
        startedAt: i.started_at,
        checklist: chk.data || [],
        options: opts.data || [],
        priorities: pri.data || [],
        transcript: lines,
        words: wordsOf(i.field_data),
        transcriptSource:
          src === 'server_final' ? 'full recording' : src === 'device_live' ? "phone's live text, may have gaps" : src,
        steps,
        ...mergeAI(ten.data, await platformAI(admin)),
      },
      AI_KEY
    );
    const run = await admin
      .from('model_runs')
      .insert({
        tenant_id: i.tenant_id,
        interaction_id: iid,
        task: 'post_call_review',
        model: r.model,
        input_ref: { transcript_source: src, lines: lines.length, steps: steps.length },
        output: r.analysis
          ? {
              priorities: r.analysis.priorities.length,
              objections: r.analysis.objections.length,
              missed_steps: r.analysis.missed_steps.length,
              total: r.analysis.total,
            }
          : { refused: true },
        latency_ms: Date.now() - t0,
        cost_usd: r.costUsd,
        ok: !!r.analysis,
        error: r.refused ? 'refused' : null,
      })
      .select('id')
      .single();
    if (!r.analysis) return { ok: true, status: 'refused' };
    const a = r.analysis,
      runId = run.data?.id || null,
      T = i.tenant_id,
      at = new Date().toISOString();
    const v = { v: 1, model: r.model, at, transcript_source: src }; // the "v" key: which review wrote the row

    // replace this visit's earlier AI review; keep everything the phone, the rules, the transcript and the leader wrote
    await Promise.all([
      admin.from('priorities').delete().eq('interaction_id', iid).eq('source', 'ai'),
      admin.from('insights').delete().eq('interaction_id', iid).eq('source', 'ai').in('kind', REVIEW_KINDS),
      admin.from('step_events').delete().eq('interaction_id', iid).eq('actor', 'ai').eq('detail->>post_call', 'true'),
    ]);
    if (a.priorities.length) {
      const e = await admin.from('priorities').insert(
        a.priorities.map((p, n) => ({
          tenant_id: T,
          interaction_id: iid,
          topic: p.topic.slice(0, 80),
          weight: p.weight,
          rank: n + 1,
          evidence: p.quotes.map(q => ({ text: q.text, at: q.at, tone: null, why: p.why })),
          source: 'ai',
        }))
      );
      if (e.error) throw new Error('priorities: ' + e.error.message);
    }
    const ins = [
      ...a.objections.map(o => ({ kind: 'objection', payload: { ...v, ...o } })),
      ...a.buying_signals.map(b => ({ kind: 'buying_signal', payload: { ...v, ...b } })),
      ...a.followup_actions.map(f => ({ kind: 'followup_action', payload: { ...v, ...f } })),
      ...a.risks.map(x => ({ kind: 'risk', payload: { ...v, ...x } })),
      { kind: 'marketing_segment', payload: { ...v, ...a.marketing } },
      ...(i.track === 'sales' || a.buyer.style !== 'unclear'
        ? [{ kind: 'buyer_read', payload: { ...v, ...a.buyer } }]
        : []),
    ].map(x => ({ tenant_id: T, interaction_id: iid, source: 'ai', model_run_id: runId, ...x }));
    const ei = await admin.from('insights').insert(ins);
    if (ei.error) throw new Error('insights: ' + ei.error.message);
    if (a.missed_steps.length) {
      const title = Object.fromEntries(steps.map(st => [st.id, st.title]));
      const es = await admin.from('step_events').insert(
        a.missed_steps.map((m, k) => ({
          tenant_id: T,
          interaction_id: iid,
          step_id: m.step_id,
          step_title: title[m.step_id] || null,
          event: 'missed',
          actor: 'ai',
          at,
          client_ref: 'ai-review:' + m.step_id + ':' + k,
          detail: { what: m.what, post_call: true, model_run_id: runId },
        }))
      );
      if (es.error) throw new Error('steps: ' + es.error.message);
    }
    if (a.total != null) {
      const label = Object.fromEntries(SALES_SCORECARD.flatMap(c => c.items.map(it => [it.id, { ...it, cat: c.key }])));
      const sc = await admin.from('scores').upsert(
        {
          tenant_id: T,
          interaction_id: iid,
          member_id: i.member_id,
          scorecard: 'sales_100',
          total: a.total,
          max: 100,
          tier: tierOf(a.total),
          items: a.scorecard.map(x => ({ ...x, label: label[x.id].label, max: label[x.id].max, cat: label[x.id].cat })),
          strengths: a.strengths,
          improvements: a.improvements,
          scored_by: 'ai',
          model_run_id: runId,
        },
        { onConflict: 'interaction_id,scorecard,scored_by' }
      );
      if (sc.error) throw new Error('score: ' + sc.error.message);
    }
    await admin.from('events').insert({
      tenant_id: T,
      type: 'review.ready',
      entity: 'interactions',
      entity_id: iid,
      interaction_id: iid,
      payload: { total: a.total, missed_steps: a.missed_steps.length, risks: a.risks.length },
    });
    return { ok: true, status: 'done' };
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error('review', iid, msg);
    await admin.from('model_runs').insert({
      tenant_id: i.tenant_id,
      interaction_id: iid,
      task: 'post_call_review',
      model: ANALYSIS_MODEL,
      latency_ms: Date.now() - t0,
      ok: false,
      error: msg.slice(0, 500),
    });
    return { ok: false, status: 'failed', error: msg };
  }
}

// ---------- follow-up email draft (Claude Sonnet, email.ts, Part 21) ----------
// Runs after the summary and the review are saved, and builds on both. Writes the email into the visit's
// 'communication' insight (email_subject, email_body, email_notes); the text message the summary wrote stays.
// If this fails, the summary's own shorter email stays as the draft.
export async function writeEmail(iid: string): Promise<{ ok: boolean; status: string; error?: string }> {
  const { data: i } = await admin
    .from('interactions')
    .select('id, tenant_id, member_id, customer_id, track, outcome, sold_amount, started_at, field_data')
    .eq('id', iid)
    .maybeSingle();
  if (!i) return { ok: false, status: 'missing' };
  const [ten, mem, cust, chk, opts, pri, tx, ins] = await Promise.all([
    admin
      .from('tenants')
      .select('name, outside_ai, ai_principles, ai_company_facts, ai_avoid_phrases, company_profile')
      .eq('id', i.tenant_id)
      .maybeSingle(),
    admin.from('members').select('full_name').eq('id', i.member_id).maybeSingle(),
    i.customer_id
      ? admin.from('customers').select('name').eq('id', i.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('checklist_results')
      .select('label, item_id, kind, value, passed, unit')
      .eq('interaction_id', iid)
      .order('id'),
    admin.from('options').select('title, price, chosen').eq('interaction_id', iid).order('position'),
    admin.from('priorities').select('topic, rank, evidence').eq('interaction_id', iid).order('rank'),
    admin
      .from('transcript_segments')
      .select('source, start_ms, speaker, text, tone, relevance')
      .eq('interaction_id', iid)
      .order('start_ms')
      .limit(20000),
    admin
      .from('insights')
      .select('id, kind, payload')
      .eq('interaction_id', iid)
      .eq('source', 'ai')
      .in('kind', ['summary', 'communication', 'objection', 'followup_action'])
      .order('id'),
  ]);
  if (!ten.data || ten.data.outside_ai === false) return { ok: true, status: 'blocked' };
  const rows = (ins.data || []) as { id: number; kind: string; payload: Record<string, unknown> }[];
  const comm = rows.filter(r => r.kind === 'communication').pop();
  if (!comm) return { ok: true, status: 'no_summary' };
  if (comm.payload.status === 'sent') return { ok: true, status: 'already_sent' }; // never change what the customer already has
  const all = (tx.data || []) as (Line & { source: string; relevance?: string })[];
  const src = ['server_final', 'manual', 'server_live', 'device_live'].find(s => all.some(l => l.source === s)) || null;
  const lines = all.filter(l => l.source === src && (!l.relevance || l.relevance === 'conversation'));
  const prio = (pri.data || []) as { topic: string; rank: number | null; evidence?: { why?: string }[] }[];
  const review: ReviewPart = {
    priorities: prio.map(p => ({ topic: p.topic, why: (p.evidence || [])[0]?.why || null })).slice(0, 5),
    objections: rows.filter(r => r.kind === 'objection').map(r => r.payload as ReviewPart['objections'][number]),
    followup_actions: rows
      .filter(r => r.kind === 'followup_action')
      .map(r => r.payload as ReviewPart['followup_actions'][number]),
  };
  const t0 = Date.now();
  try {
    const r = await composeEmail(
      {
        company: ten.data?.name || 'the company',
        employee: mem.data?.full_name || 'the technician',
        track: i.track,
        visitType: null,
        outcome: i.outcome,
        soldAmount: i.sold_amount,
        customerFirst: firstName(cust.data?.name),
        startedAt: i.started_at,
        checklist: chk.data || [],
        options: opts.data || [],
        priorities: prio.map(p => ({ topic: p.topic, rank: p.rank })),
        transcript: lines,
        words: wordsOf(i.field_data),
        transcriptSource:
          src === 'server_final' ? 'full recording' : src === 'device_live' ? "phone's live text, may have gaps" : src,
        summary: (rows.filter(r => r.kind === 'summary').pop()?.payload || null) as SummaryPart | null,
        review,
        ...mergeAI(ten.data, await platformAI(admin)),
      },
      AI_KEY
    );
    await admin.from('model_runs').insert({
      tenant_id: i.tenant_id,
      interaction_id: iid,
      task: 'followup_email',
      model: r.model,
      input_ref: {
        transcript_source: src,
        lines: lines.length,
        priorities: review.priorities.length,
        objections: review.objections.length,
        own_principles: !!ten.data?.ai_principles,
      },
      output: r.email
        ? {
            words: r.email.body.split(/\s+/).length,
            back_pocket: r.email.back_pocket.length,
            checks: r.email.check_before_sending.length,
          }
        : { refused: true },
      latency_ms: Date.now() - t0,
      cost_usd: r.costUsd,
      ok: !!r.email,
      error: r.refused ? 'refused' : null,
    });
    if (!r.email) return { ok: true, status: 'refused' };
    const e = r.email;
    const up = await admin
      .from('insights')
      .update({
        payload: {
          ...comm.payload,
          email_subject: e.subject,
          email_body: e.body,
          email_notes: {
            built_on: e.built_on,
            three_questions: e.three_questions,
            back_pocket: e.back_pocket,
            check_before_sending: e.check_before_sending,
            model: r.model,
            at: new Date().toISOString(),
          },
        },
      })
      .eq('id', comm.id);
    if (up.error) throw new Error(up.error.message);
    return { ok: true, status: 'done' };
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error('email', iid, msg);
    await admin.from('model_runs').insert({
      tenant_id: i.tenant_id,
      interaction_id: iid,
      task: 'followup_email',
      model: EMAIL_MODEL,
      latency_ms: Date.now() - t0,
      ok: false,
      error: msg.slice(0, 500),
    });
    return { ok: false, status: 'failed', error: msg };
  }
}
