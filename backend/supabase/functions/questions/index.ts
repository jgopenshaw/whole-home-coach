// Whole-Home Coach: the Question Engine's server function (Supabase Edge Function "questions").
// ---------------------------------------------------------------------------------
//   POST ?action=practice  body {card: 'A'..'F', buyer?, turns?: [{from:'rep'|'homeowner', text}], line, mood?, revealed?}
//        Signed in as anyone active in a company. The AI plays the homeowner on the scenario card (practice mode).
//        -> {ok, status: 'answered' | 'off' | 'blocked' | 'refused' | 'failed', answer?, revealed_hidden?, mood?}
//        On anything but 'answered' the phone uses the scripted homeowner from the shared Question Engine.
//   GET  ?action=health -> {ok, ai}
// Nothing said in practice is stored. Each call is logged in model_runs (task 'practice_homeowner', no text).
// Secrets: ANTHROPIC_API_KEY (without it: status 'off'). QUESTIONS_MODEL_PRACTICE (optional, default Haiku 5.5).
// A company with tenants.outside_ai = false gets status 'blocked': nothing goes to Claude.

import { createClient } from "npm:@supabase/supabase-js@2";
import { PRACTICE_MODEL, practiceAnswer, turnsOf, validBuyer, validCard } from "./practice.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const AI_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let body: Record<string, unknown> = {};
  if (req.method === "POST") body = await req.json().catch(() => ({}));
  const action = new URL(req.url).searchParams.get("action") || String(body.action || "");
  try {
    if (action === "practice" && req.method === "POST") return await practice(req, body);
    if (action === "health") return json({ ok: true, ai: AI_KEY ? PRACTICE_MODEL : "off" });
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

async function practice(req: Request, b: Record<string, unknown>) {
  const card = validCard(b.card);
  if (!card) return json({ error: "card required (A to F)" }, 400);
  const line = String(b.line ?? "").trim().slice(0, 400);
  if (!line) return json({ error: "line required" }, 400);

  const user = createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ error: "sign in first" }, 401);
  const { data: m } = await admin.from("members").select("id, tenant_id").eq("user_id", u.user.id).eq("active", true).maybeSingle();
  if (!m) return json({ error: "not a member of a company" }, 403);
  if (!AI_KEY) return json({ ok: true, status: "off" });
  // a company that does not allow outside AI never sends anything to Claude (unreadable = not allowed)
  const { data: ten } = await admin.from("tenants").select("outside_ai").eq("id", m.tenant_id).maybeSingle();
  if (!ten || ten.outside_ai === false) return json({ ok: true, status: "blocked" });

  const v = { card, buyer: validBuyer(b.buyer, card), turns: turnsOf(b.turns), line, mood: String(b.mood || ""), revealed: !!b.revealed };
  const t0 = Date.now();
  try {
    const r = await practiceAnswer(v, AI_KEY);
    await admin.from("model_runs").insert({
      tenant_id: m.tenant_id, task: "practice_homeowner", model: r.model,
      input_ref: { card, buyer: v.buyer, turns: v.turns.length },
      output: r.result ? { revealed_hidden: r.result.revealed_hidden, mood: r.result.mood } : { refused: true },
      latency_ms: Date.now() - t0, cost_usd: r.costUsd, ok: !!r.result, error: r.refused ? "refused" : null,
    });
    if (!r.result) return json({ ok: true, status: "refused" });
    return json({ ok: true, status: "answered", ...r.result });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    console.error("practice", msg);
    await admin.from("model_runs").insert({ tenant_id: m.tenant_id, task: "practice_homeowner", model: PRACTICE_MODEL,
      latency_ms: Date.now() - t0, ok: false, error: msg.slice(0, 500) });
    return json({ ok: false, status: "failed", error: msg });
  }
}
