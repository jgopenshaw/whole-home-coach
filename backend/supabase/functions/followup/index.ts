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
// Secrets: ANTHROPIC_API_KEY (without it: status 'off', nothing written, nothing breaks). SUMMARY_MODEL (optional).

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import { firstName, summarize, SUMMARY_MODEL, type Line, type VisitInput } from "./summary.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const AI_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const DG_KEY = Deno.env.get("DEEPGRAM_API_KEY") || "";
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const action = new URL(req.url).searchParams.get("action") || String(b.action || "");
  try {
    if (action === "summarize" && req.method === "POST") return await summarizeReq(req, b);
    if (action === "sweep" && req.method === "POST") return await sweep(req);
    if (action === "health") return json({ ok: true, ai: AI_KEY ? SUMMARY_MODEL : "off" });
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

const isService = (req: Request) => (req.headers.get("Authorization") || "") === "Bearer " + SERVICE;
function userClient(req: Request): SupabaseClient {
  return createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
}

// deno-lint-ignore no-explicit-any
async function summarizeReq(req: Request, b: any) {
  const iid = String(b.interaction_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(iid)) return json({ error: "interaction_id required" }, 400);
  if (!isService(req)) {
    // Row Level Security decides: the employee who owns the visit, or a leader who can see it
    const db = userClient(req);
    const { data: u } = await db.auth.getUser();
    if (!u?.user) return json({ error: "sign in first" }, 401);
    const { data: seen } = await db.from("interactions").select("id").eq("id", iid).maybeSingle();
    if (!seen) return json({ error: "not found" }, 404);
  }
  if (!AI_KEY) return json({ ok: true, status: "off" });
  if (!b.force && await transcriptPending(iid)) return json({ ok: true, status: "waiting" });
  return json(await writeSummary(iid));
}

/** A recording that is still on its way to a full transcript: wait for it, the recording function calls back. */
async function transcriptPending(iid: string): Promise<boolean> {
  if (!DG_KEY) return false;
  const { data } = await admin.from("recordings").select("status").eq("interaction_id", iid);
  return (data || []).some((r) => ["recording", "uploading", "uploaded", "processing"].includes(r.status));
}

export async function writeSummary(iid: string): Promise<{ ok: boolean; status: string; error?: string }> {
  const { data: i } = await admin.from("interactions").select("id, tenant_id, member_id, customer_id, track, outcome, sold_amount, started_at, field_data").eq("id", iid).maybeSingle();
  if (!i) return { ok: false, status: "missing" };
  const [ten, mem, cust, chk, opts, pri, tx, prev] = await Promise.all([
    admin.from("tenants").select("name").eq("id", i.tenant_id).maybeSingle(),
    admin.from("members").select("full_name").eq("id", i.member_id).maybeSingle(),
    i.customer_id ? admin.from("customers").select("name").eq("id", i.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("checklist_results").select("label, item_id, kind, value, passed, unit").eq("interaction_id", iid).order("id"),
    admin.from("options").select("title, price, chosen").eq("interaction_id", iid).order("position"),
    admin.from("priorities").select("topic, rank, source").eq("interaction_id", iid).order("rank"),
    admin.from("transcript_segments").select("source, start_ms, speaker, text, tone, relevance").eq("interaction_id", iid).order("start_ms").limit(20000),
    admin.from("insights").select("id, payload").eq("interaction_id", iid).eq("kind", "communication").eq("source", "ai"),
  ]);
  // best transcript: the full one after the call, else the server's live text, else the phone's
  const all = (tx.data || []) as (Line & { source: string; relevance?: string })[];
  const src = ["server_final", "manual", "server_live", "device_live"].find((s) => all.some((l) => l.source === s)) || null;
  const lines = all.filter((l) => l.source === src && (!l.relevance || l.relevance === "conversation"));
  // one priority list: the transcript's when there is one, else the phone's
  const pr = (pri.data || []) as { topic: string; rank: number | null; source: string }[];
  const prSrc = ["transcript", "ai", "rule", "employee"].find((s) => pr.some((p) => p.source === s));
  const input: VisitInput = {
    company: ten.data?.name || "the company", employee: mem.data?.full_name || "the technician", track: i.track,
    visitType: (i.field_data?.job?.booked as string) || null,
    outcome: i.outcome, soldAmount: i.sold_amount, customerFirst: firstName(cust.data?.name), startedAt: i.started_at,
    checklist: chk.data || [], options: opts.data || [], priorities: pr.filter((p) => p.source === prSrc), transcript: lines,
    transcriptSource: src === "server_final" ? "full recording" : src === "device_live" ? "phone's live text, may have gaps" : src,
  };
  const t0 = Date.now();
  try {
    const r = await summarize(input, AI_KEY);
    await admin.from("model_runs").insert({
      tenant_id: i.tenant_id, interaction_id: iid, task: "post_call_summary", model: r.model,
      input_ref: { transcript_source: src, lines: lines.length, checklist: input.checklist.length, options: input.options.length },
      output: r.summary ? { findings: r.summary.findings.length, safety_flags: r.summary.safety_flags.length } : { refused: true },
      latency_ms: Date.now() - t0, cost_usd: r.costUsd, ok: !!r.summary, error: r.refused ? "refused" : null,
    });
    if (!r.summary) return { ok: true, status: "refused" };
    const s = r.summary, at = new Date().toISOString();
    const sentAlready = ((prev.data || []) as { payload: { status?: string } }[]).some((x) => x.payload?.status === "sent");
    await admin.from("insights").delete().eq("interaction_id", iid).eq("source", "ai").eq("kind", "summary");
    const rows: Record<string, unknown>[] = [{ tenant_id: i.tenant_id, interaction_id: iid, kind: "summary", source: "ai",
      payload: { headline: s.headline, cares_about: s.cares_about, findings: s.findings, options_shown: s.options_shown, decision: s.decision,
                 next_step: s.next_step, safety_flags: s.safety_flags, transcript_source: src, model: r.model, at } }];
    if (!sentAlready) {   // a follow-up the employee already sent stays as it was sent
      await admin.from("insights").delete().eq("interaction_id", iid).eq("source", "ai").eq("kind", "communication");
      rows.push({ tenant_id: i.tenant_id, interaction_id: iid, kind: "communication", source: "ai",
        payload: { purpose: "followup", status: "draft", text: s.followup_text, email_subject: s.followup_email_subject, email_body: s.followup_email_body,
                   to_first_name: input.customerFirst, model: r.model, at } });
    }
    const ins = await admin.from("insights").insert(rows);
    if (ins.error) throw new Error(ins.error.message);
    await admin.from("events").insert({ tenant_id: i.tenant_id, type: "summary.ready", entity: "interactions", entity_id: iid, interaction_id: iid,
      payload: { safety_flags: s.safety_flags.length, transcript_source: src, followup_kept: sentAlready } });
    return { ok: true, status: "done" };
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error("summary", iid, msg);
    await admin.from("model_runs").insert({ tenant_id: i.tenant_id, interaction_id: iid, task: "post_call_summary", model: SUMMARY_MODEL,
      latency_ms: Date.now() - t0, ok: false, error: msg.slice(0, 500) });
    return { ok: false, status: "failed", error: msg };
  }
}

async function sweep(req: Request) {
  if (!isService(req)) return json({ error: "not allowed" }, 403);
  if (!AI_KEY) return json({ ok: true, status: "off", done: [] });
  const { data, error } = await admin.rpc("followup_due", { p_limit: 4 });
  if (error) return json({ error: error.message }, 500);
  const done: { id: string; status: string }[] = [];
  for (const r of (data || []) as { interaction_id: string }[]) {
    if (!DG_KEY || !(await transcriptPending(r.interaction_id))) done.push({ id: r.interaction_id, status: (await writeSummary(r.interaction_id)).status });
  }
  return json({ ok: true, done });
}
