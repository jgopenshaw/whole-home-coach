// Whole-Home Coach: the Question Engine's server function (Supabase Edge Function "questions").
// ---------------------------------------------------------------------------------
//   POST ?action=practice  body {card: 'A'..'F', buyer?, turns?: [{from:'rep'|'homeowner', text}], line, mood?, revealed?}
//        Signed in as anyone active in a company. The AI plays the homeowner on the scenario card (practice mode).
//        -> {ok, status: 'answered' | 'off' | 'blocked' | 'refused' | 'failed', answer?, revealed_hidden?, mood?}
//        On anything but 'answered' the phone uses the scripted homeowner from the shared Question Engine.
//   POST ?action=next  body {stage, step?, track, buyer?, buyer_data?, lines: [{who, text}], state, rules?, consent: true, interaction_id?}
//        Signed in. The AI writes the rep's next question for a live visit, checked by the same six rules the phone uses
//        (and quotes must be the homeowner's own words). -> {ok, status: 'answered' | 'guarded' | 'off' | 'blocked' |
//        'no_consent' | 'refused' | 'failed', question?, rung?, topic?, why?, alternates?}. Anything but 'answered': the
//        phone keeps the rules engine's question. Logged in model_runs (task 'next_question', no text).
//   GET  ?action=health -> {ok, ai}
// Nothing said in practice is stored. Each call is logged in model_runs (task 'practice_homeowner', no text).
// Secrets: ANTHROPIC_API_KEY (without it: status 'off'). QUESTIONS_MODEL_PRACTICE (optional, default Haiku 5.5).
// A company with tenants.outside_ai = false gets status 'blocked': nothing goes to Claude.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { mergeAI, platformAI } from '../_shared/platform.ts';
import { PRACTICE_MODEL, practiceAnswer, turnsOf, validBuyer, validCard } from './practice.ts';
import { buyerOfData } from '../_shared/buyer.ts';
import { NEXT_MODEL, nextQuestion, type Line, type NextInput } from './next.ts';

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
  let body: Record<string, unknown> = {};
  if (req.method === 'POST') body = await req.json().catch(() => ({}));
  const action = new URL(req.url).searchParams.get('action') || String(body.action || '');
  try {
    if (action === 'practice' && req.method === 'POST') return await practice(req, body);
    if (action === 'next' && req.method === 'POST') return await next(req, body);
    if (action === 'health')
      return json({ ok: true, ai: AI_KEY ? NEXT_MODEL : 'off', practice: AI_KEY ? PRACTICE_MODEL : 'off' });
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

async function practice(req: Request, b: Record<string, unknown>) {
  const card = validCard(b.card);
  if (!card) return json({ error: 'card required (A to F)' }, 400);
  const line = String(b.line ?? '')
    .trim()
    .slice(0, 400);
  if (!line) return json({ error: 'line required' }, 400);

  const user = createClient(URL_, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ error: 'sign in first' }, 401);
  const { data: m } = await admin
    .from('members')
    .select('id, tenant_id')
    .eq('user_id', u.user.id)
    .eq('active', true)
    .maybeSingle();
  if (!m) return json({ error: 'not a member of a company' }, 403);
  if (!AI_KEY) return json({ ok: true, status: 'off' });
  // a company that does not allow outside AI never sends anything to Claude (unreadable = not allowed)
  const { data: ten } = await admin.from('tenants').select('outside_ai').eq('id', m.tenant_id).maybeSingle();
  if (!ten || ten.outside_ai === false) return json({ ok: true, status: 'blocked' });

  const v = {
    card,
    buyer: validBuyer(b.buyer, card),
    turns: turnsOf(b.turns),
    line,
    mood: String(b.mood || ''),
    revealed: !!b.revealed,
  };
  const t0 = Date.now();
  try {
    const r = await practiceAnswer(v, AI_KEY);
    await admin.from('model_runs').insert({
      tenant_id: m.tenant_id,
      task: 'practice_homeowner',
      model: r.model,
      input_ref: { card, buyer: v.buyer, turns: v.turns.length },
      output: r.result ? { revealed_hidden: r.result.revealed_hidden, mood: r.result.mood } : { refused: true },
      latency_ms: Date.now() - t0,
      cost_usd: r.costUsd,
      ok: !!r.result,
      error: r.refused ? 'refused' : null,
    });
    if (!r.result) return json({ ok: true, status: 'refused' });
    return json({ ok: true, status: 'answered', ...r.result });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error('practice', msg);
    await admin.from('model_runs').insert({
      tenant_id: m.tenant_id,
      task: 'practice_homeowner',
      model: PRACTICE_MODEL,
      latency_ms: Date.now() - t0,
      ok: false,
      error: msg.slice(0, 500),
    });
    return json({ ok: false, status: 'failed', error: msg });
  }
}

const STAGE_KEYS = [
  'frame',
  'uncover',
  'situation',
  'outcome',
  'qualify',
  'summary',
  'inspect',
  'reframe',
  'present',
  'commit',
  'turnover',
  'followup',
];
const BUYER_KEYS = ['neutral', 'driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged'];
const cut = (v: unknown, n: number) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

async function next(req: Request, b: Record<string, unknown>) {
  const stage = STAGE_KEYS.includes(String(b.stage)) ? String(b.stage) : 'uncover';
  const lines: Line[] = (Array.isArray(b.lines) ? b.lines : [])
    .slice(-10)
    .map(l => {
      const x = l as Record<string, unknown>;
      const who =
        x?.who === 'rep' ? ('rep' as const) : x?.who === 'homeowner' ? ('homeowner' as const) : ('unknown' as const);
      return { who, text: cut(x?.text, 400) };
    })
    .filter(l => l.text);
  if (!lines.length) return json({ error: 'lines required' }, 400);

  const user = createClient(URL_, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ error: 'sign in first' }, 401);
  const { data: m } = await admin
    .from('members')
    .select('id, tenant_id')
    .eq('user_id', u.user.id)
    .eq('active', true)
    .maybeSingle();
  if (!m) return json({ error: 'not a member of a company' }, 403);
  // the conversation is only used while the homeowner has agreed to it
  if (b.consent !== true) return json({ ok: true, status: 'no_consent' });
  if (!AI_KEY) return json({ ok: true, status: 'off' });
  const { data: ten } = await admin
    .from('tenants')
    .select('outside_ai, ai_principles, ai_company_facts, ai_avoid_phrases, company_profile')
    .eq('id', m.tenant_id)
    .maybeSingle();
  if (!ten || ten.outside_ai === false) return json({ ok: true, status: 'blocked' });
  // the visit, if given, must be this person's own
  let iid: string | null = /^[0-9a-f-]{36}$/i.test(String(b.interaction_id || '')) ? String(b.interaction_id) : null;
  if (iid) {
    const { data: i } = await admin.from('interactions').select('id').eq('id', iid).eq('member_id', m.id).maybeSingle();
    if (!i) iid = null;
  }

  const st = (b.state && typeof b.state === 'object' ? b.state : {}) as Record<string, unknown>;
  const rules = b.rules && typeof b.rules === 'object' ? (b.rules as Record<string, unknown>) : null;
  const buyer = BUYER_KEYS.includes(String(b.buyer)) ? String(b.buyer) : 'neutral';
  const v: NextInput = {
    track: b.track === 'tech' ? 'tech' : 'sales',
    stage,
    step: cut(b.step, 120) || null,
    buyer,
    buyerData: buyerOfData(
      b.buyer_data && typeof b.buyer_data === 'object' ? (b.buyer_data as Record<string, unknown>) : null
    ),
    lines,
    state: {
      must: (Array.isArray(st.must) ? st.must : []).map(x => cut(x, 20)).slice(0, 6),
      asked: (Array.isArray(st.asked) ? st.asked : []).map(x => cut(x, 20)).slice(0, 6),
      topics: Object.fromEntries(
        Object.entries(
          (st.topics && typeof st.topics === 'object' ? st.topics : {}) as Record<string, Record<string, unknown>>
        )
          .slice(0, 10)
          .map(([k, t]) => [
            cut(k, 20),
            { rung: t?.rung ? cut(t.rung, 10) : null, pain: Math.max(0, Math.min(3, Number(t?.pain) || 0)) },
          ])
      ),
      priority: st.priority ? cut(st.priority, 200) : null,
      contract: st.contract ? cut(st.contract, 10) : null,
      quotes: (Array.isArray(st.quotes) ? st.quotes : [])
        .map(x => cut(x, 160))
        .filter(Boolean)
        .slice(-8),
    },
    rules:
      rules && rules.question
        ? {
            question: cut(rules.question, 300),
            rung: rules.rung ? cut(rules.rung, 10) : null,
            topic: rules.topic ? cut(rules.topic, 20) : null,
            why: rules.why ? cut(rules.why, 120) : null,
          }
        : null,
    ...mergeAI(ten, await platformAI(admin)),
  };
  const t0 = Date.now();
  try {
    const r = await nextQuestion(v, AI_KEY);
    await admin.from('model_runs').insert({
      tenant_id: m.tenant_id,
      interaction_id: iid,
      task: 'next_question',
      model: r.model,
      input_ref: { stage, buyer, lines: lines.length, rules: !!v.rules },
      output: r.next
        ? { rung: r.next.rung, topic: r.next.topic, alternates: r.next.alternates.length }
        : { guarded: !r.refused, reason: r.reason },
      latency_ms: Date.now() - t0,
      cost_usd: r.costUsd,
      ok: !!r.next,
      error: r.refused ? 'refused' : r.next ? null : 'guarded: ' + r.reason,
    });
    if (r.refused) return json({ ok: true, status: 'refused' });
    if (!r.next) return json({ ok: true, status: 'guarded', reason: r.reason });
    return json({ ok: true, status: 'answered', ...r.next });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error('next', msg);
    await admin.from('model_runs').insert({
      tenant_id: m.tenant_id,
      interaction_id: iid,
      task: 'next_question',
      model: NEXT_MODEL,
      latency_ms: Date.now() - t0,
      ok: false,
      error: msg.slice(0, 500),
    });
    return json({ ok: false, status: 'failed', error: msg });
  }
}
