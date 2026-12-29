// Whole-Home Coach: recording intake (Supabase Edge Function "recording")
// ---------------------------------------------------------------
// The phones send audio here in chunks while they record, with the screen on or off.
//
//   POST ?action=start     signed-in employee opens a recording for an interaction
//                          body {recording_id, interaction_id, client_ref, source, upload_token, sample_rate?, bitrate?, codec?}
//                          (recording_id is made on the phone, so recording can start with no signal)
//                          -> {recording_id, upload_url}
//   PUT  ?action=chunk     one chunk of AAC audio (raw body), header x-upload-token
//                          query rid, seq, start_ms, duration_ms
//                          optional header x-levels: base64 loudness, one byte per 100 ms (dB below full scale)
//   POST ?action=finish    all chunks sent: body {total, duration_ms, gaps}, header x-upload-token
//   POST ?action=retranscribe  leader re-runs the full transcript: body {recording_id} (signed in)
//   POST ?action=purge     deletes raw audio past each company's retention period (scheduled daily;
//                          Authorization: Bearer <service role key>)
//   POST ?action=sweep     every 10 minutes (same key): retries transcripts stuck or failed, transcribes
//                          recordings whose phone never sent "finish", reports pieces still missing (lib.ts sweepPlan)
//
// Chunks join byte for byte into the full file (ADTS framing). When every chunk is in, the
// function joins them into full.aac, sends it to the transcription engine with speaker labels,
// and writes transcript_segments (source server_final). With LIVE_TRANSCRIBE=on it also
// transcribes each chunk as it arrives (source server_live), so the pod leader sees the
// conversation within about a minute even while the phone screen is off.
//
// Secrets (supabase secrets set ...): DEEPGRAM_API_KEY (optional: without it audio is stored but
// not transcribed), LIVE_TRANSCRIBE=on|off (default off; on = leader also sees text within a minute while the phone screen is off, about double the transcription cost). SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Vocabulary: every transcription request names the words to listen for (Deepgram keyterms): the company's list
// (tenants.settings.vocabulary, leader console > Settings), the process's price book, and built-in terms for the
// visit's trades (vocab.ts). No extra cost. The count sent is logged on the model run.
//
// Post-call summary: once the full transcript is saved, the "followup" function writes the summary and the
// follow-up draft (needs ANTHROPIC_API_KEY).
//
// ANTHROPIC_API_KEY (optional): after the full transcript, an AI pass marks lines that are not
// part of the tech-customer conversation (TV, radio, other rooms). AI_CLEANUP_MODEL overrides the model.
//
// Background voices: before the full transcript is saved, each engine speaker is checked against
// the phone's loudness record (lib.ts classifySpeakers). Distant, detached speakers are saved
// with relevance = 'background'; the AI pass marks more lines 'off_topic'. Nothing is deleted.

import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  base64ToBytes,
  buildSegments,
  byteaToBytes,
  bytesToBytea,
  classifySpeakers,
  concatChunks,
  levelTimeline,
  pickEmployeeSpeaker,
  sha256Hex,
  sweepPlan,
  type SweepRow,
} from './lib.ts';
import { aiCleanup, cleanupCost, CLEANUP_MODEL } from './ai_cleanup.ts';
import { addKeyterms, buildKeyterms, tradesFor } from './vocab.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const DG_KEY = Deno.env.get('DEEPGRAM_API_KEY') || '';
const LIVE = (Deno.env.get('LIVE_TRANSCRIBE') || 'off') === 'on'; // off by default: halves transcription cost
const DG_MODEL = Deno.env.get('DEEPGRAM_MODEL') || 'nova-3';
const AI_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const BUCKET = 'recordings';

const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-upload-token, x-levels',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// deno-lint-ignore no-explicit-any
const bg = (p: Promise<unknown>) => {
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(p);
  else p.catch(console.error);
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const action = url.searchParams.get('action') || '';
  try {
    if (action === 'start' && req.method === 'POST') return await start(req);
    if (action === 'chunk' && req.method === 'PUT') return await chunk(req, url);
    if (action === 'finish' && req.method === 'POST') return await finish(req, url);
    if (action === 'retranscribe' && req.method === 'POST') return await retranscribe(req);
    if (action === 'purge' && req.method === 'POST') return await purge(req);
    if (action === 'sweep' && req.method === 'POST') return await sweep(req);
    if (action === 'health')
      return json({ ok: true, transcription: DG_KEY ? DG_MODEL : 'off', live: LIVE && !!DG_KEY });
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

function userClient(req: Request): SupabaseClient {
  return createClient(URL_, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
  });
}

// ---------- start ----------
async function start(req: Request) {
  const b = await req.json();
  if (!b.interaction_id || !b.client_ref || !b.upload_token || String(b.upload_token).length < 24) {
    return json({ error: 'interaction_id, client_ref and upload_token (24+ chars) are required' }, 400);
  }
  const db = userClient(req);
  const { data: u } = await db.auth.getUser();
  if (!u?.user) return json({ error: 'sign in first' }, 401);
  // Row Level Security decides: only the employee who owns the interaction can open a recording for it.
  const { data: inter, error: ie } = await db
    .from('interactions')
    .select('id, tenant_id, member_id')
    .eq('id', b.interaction_id)
    .maybeSingle();
  if (ie || !inter) return json({ error: 'interaction not found' }, 404);
  let rec = (
    await db
      .from('recordings')
      .select('id')
      .eq('tenant_id', inter.tenant_id)
      .eq('client_ref', b.client_ref)
      .maybeSingle()
  ).data;
  if (!rec) {
    const ins = await db
      .from('recordings')
      .insert({
        ...(b.recording_id && /^[0-9a-f-]{36}$/i.test(b.recording_id) ? { id: b.recording_id } : {}),
        interaction_id: inter.id,
        member_id: inter.member_id,
        client_ref: b.client_ref,
        source: ['native_ios', 'native_android', 'web'].includes(b.source) ? b.source : 'web',
        codec: b.codec || 'aac_adts',
        sample_rate: b.sample_rate || 16000,
        bitrate: b.bitrate || 32000,
        started_at: b.started_at || new Date().toISOString(),
        status: 'recording',
      })
      .select('id')
      .single();
    if (ins.error) return json({ error: ins.error.message }, 403);
    rec = ins.data;
  }
  await admin
    .from('recording_secrets')
    .upsert({ recording_id: rec!.id, upload_token_hash: await sha256Hex(b.upload_token) });
  return json({ recording_id: rec!.id, upload_url: `${URL_}/functions/v1/recording` });
}

// The phone proves it may upload to this recording with the token it made at start.
// 409 = not registered yet (the phone started recording with no signal; its "start" call is still
// waiting in its outbox): the phone keeps the chunk and tries again later. 403 = wrong token: stop.
// deno-lint-ignore no-explicit-any
async function authRecording(req: Request, rid: string | null): Promise<{ rec?: any; res?: Response }> {
  const token = req.headers.get('x-upload-token') || '';
  if (!rid || !token || !/^[0-9a-f-]{36}$/i.test(rid)) return { res: json({ error: 'not allowed' }, 403) };
  const { data: sec } = await admin
    .from('recording_secrets')
    .select('upload_token_hash')
    .eq('recording_id', rid)
    .maybeSingle();
  if (!sec) return { res: json({ error: 'recording not registered yet, retry later' }, 409) };
  if (sec.upload_token_hash !== (await sha256Hex(token))) return { res: json({ error: 'not allowed' }, 403) };
  const { data: rec } = await admin.from('recordings').select('*').eq('id', rid).maybeSingle();
  if (!rec || rec.status === 'deleted') return { res: json({ error: 'recording deleted' }, 410) };
  return { rec };
}

const chunkPath = (rec: { tenant_id: string; interaction_id: string; id: string }, seq: number) =>
  `${rec.tenant_id}/${rec.interaction_id}/${rec.id}/chunk-${String(seq).padStart(6, '0')}.aac`;

// ---------- chunk ----------
async function chunk(req: Request, url: URL) {
  const { rec, res } = await authRecording(req, url.searchParams.get('rid'));
  if (!rec) return res!;
  const seq = Number(url.searchParams.get('seq'));
  if (!Number.isInteger(seq) || seq < 0 || seq > 100000) return json({ error: 'bad seq' }, 400);
  let startMs = Number(url.searchParams.get('start_ms') ?? -1);
  let durMs = Number(url.searchParams.get('duration_ms') ?? -1);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) return json({ error: 'empty chunk' }, 400);
  if (bytes.length > 20 * 1024 * 1024) return json({ error: 'chunk too large' }, 413);
  if (startMs < 0) startMs = seq * 30000; // recovered after a crash: estimate
  if (durMs < 0) durMs = 30000;
  const path = chunkPath(rec, seq);
  const up = await admin.storage
    .from(BUCKET)
    .upload(path, bytes as BufferSource, { contentType: 'audio/aac', upsert: true });
  if (up.error) return json({ error: 'storage: ' + up.error.message }, 500);
  const lv = base64ToBytes((req.headers.get('x-levels') || '').slice(0, 8000));
  const { data: after, error } = await admin.rpc('register_chunk', {
    p_recording: rec.id,
    p_seq: seq,
    p_path: path,
    p_bytes: bytes.length,
    p_sha: await sha256Hex(bytes),
    p_start_ms: startMs,
    p_duration_ms: durMs,
    p_levels: lv && lv.length ? bytesToBytea(lv) : null,
  });
  if (error) return json({ error: error.message }, 500);
  if (LIVE && DG_KEY && rec.codec === 'aac_adts' && (await outsideAI(rec.tenant_id)))
    bg(liveTranscribe(rec, seq, startMs, bytes));
  if (after?.chunks_expected != null && after.chunks_received >= after.chunks_expected) bg(finalize(rec.id));
  return json({ ok: true, seq, received: after?.chunks_received });
}

// ---------- outside AI providers (tenants.outside_ai, Part 20) ----------
// false = this company's audio and transcripts never go to Deepgram or Claude. Unreadable = treated as false.
const OUTSIDE: Map<string, { ok: boolean; at: number }> = new Map();
async function outsideAI(tenant: string): Promise<boolean> {
  const c = OUTSIDE.get(tenant);
  if (c && Date.now() - c.at < 5 * 60e3) return c.ok;
  const { data, error } = await admin.from('tenants').select('outside_ai').eq('id', tenant).maybeSingle();
  const ok = !error && !!data && data.outside_ai !== false;
  OUTSIDE.set(tenant, { ok, at: Date.now() });
  return ok;
}

// ---------- finish ----------
async function finish(req: Request, url: URL) {
  const { rec, res } = await authRecording(req, url.searchParams.get('rid'));
  if (!rec) return res!;
  const b = await req.json().catch(() => ({}));
  const total = Math.max(0, Number(b.total) || 0);
  const upd = await admin
    .from('recordings')
    .update({
      chunks_expected: total,
      duration_ms: Number(b.duration_ms) || null,
      ended_at: new Date().toISOString(),
      gaps: Array.isArray(b.gaps) ? b.gaps : [],
      status: total === 0 ? 'failed' : 'uploading',
      error: total === 0 ? 'No audio was recorded' : null,
    })
    .eq('id', rec.id)
    .select('chunks_received, chunks_expected')
    .single();
  if (upd.error) return json({ error: upd.error.message }, 500);
  if (total > 0 && upd.data.chunks_received >= total) bg(finalize(rec.id));
  return json({ ok: true, received: upd.data.chunks_received, expected: total });
}

// ---------- retranscribe (leader) ----------
async function retranscribe(req: Request) {
  const b = await req.json();
  const db = userClient(req);
  const { data: rec } = await db.from('recordings').select('id').eq('id', b.recording_id).maybeSingle(); // RLS: must see it
  if (!rec) return json({ error: 'not found' }, 404);
  const { data: role } = await db.rpc('my_role');
  if (!['lead', 'manager', 'admin'].includes(role)) return json({ error: 'leaders only' }, 403);
  bg(finalize(rec.id, true));
  return json({ ok: true });
}

// ---------- join chunks, full transcript ----------
async function finalize(rid: string, force = false) {
  // claim the job so two last-chunk arrivals do not both run it
  const claim = await admin
    .from('recordings')
    .update({ status: 'processing' })
    .eq('id', rid)
    .in('status', force ? ['uploading', 'uploaded', 'transcribed', 'failed', 'processing'] : ['uploading', 'recording'])
    .select('*')
    .maybeSingle();
  const rec = claim.data;
  if (!rec) return;
  await admin
    .from('recordings')
    .update({ attempts: (rec.attempts || 0) + 1 })
    .eq('id', rid);
  try {
    const { data: chunks } = await admin
      .from('audio_chunks')
      .select('seq, storage_path, start_ms, levels')
      .eq('recording_id', rid)
      .order('seq');
    const parts: Uint8Array[] = [];
    for (const c of chunks || []) {
      const d = await admin.storage.from(BUCKET).download(c.storage_path);
      if (d.error) throw new Error('missing chunk ' + c.seq);
      parts.push(new Uint8Array(await d.data.arrayBuffer()));
    }
    const full = concatChunks(parts);
    const fullPath = `${rec.tenant_id}/${rec.interaction_id}/${rec.id}/full.${rec.codec === 'aac_adts' ? 'aac' : 'webm'}`;
    const up = await admin.storage.from(BUCKET).upload(fullPath, full as BufferSource, {
      contentType: rec.codec === 'aac_adts' ? 'audio/aac' : 'audio/webm',
      upsert: true,
    });
    if (up.error) throw new Error('storage: ' + up.error.message);
    await admin.from('recordings').update({ full_path: fullPath, status: 'uploaded' }).eq('id', rid);
    if (!DG_KEY) return; // stored, no transcription engine configured
    if (!(await outsideAI(rec.tenant_id))) return; // stored; this company does not allow outside AI providers (tenants.outside_ai)

    await admin.from('recordings').update({ status: 'processing' }).eq('id', rid);
    const t0 = Date.now();
    // Deepgram fetches the file itself from a short-lived link: the function does not hold a long call's audio
    // in memory while it waits, so long visits stay inside the function's limits. Bytes only as a fallback.
    const signed = await admin.storage.from(BUCKET).createSignedUrl(fullPath, 3600);
    const terms = await keytermsFor(rec.tenant_id, rec.interaction_id);
    const dg = signed.data?.signedUrl
      ? await deepgramUrl(signed.data.signedUrl, terms)
      : await deepgram(full, rec.codec === 'aac_adts' ? 'audio/aac' : 'audio/webm', terms);
    const utterances = dg?.results?.utterances || [];
    const employee = pickEmployeeSpeaker(utterances);
    const raw = buildSegments(utterances, { offsetMs: 0, employee, engine: 'deepgram:' + DG_MODEL });
    const timeline = levelTimeline((chunks || []).map(c => ({ start_ms: c.start_ms, levels: byteaToBytes(c.levels) })));
    const { segments: segs, speakers } = classifySpeakers(raw, timeline, employee == null ? null : String(employee));
    if (AI_KEY && employee != null) {
      const t1 = Date.now();
      try {
        const lines = segs
          .map((s, n) => ({ n, s }))
          .filter(x => x.s.relevance === 'conversation')
          .map(({ n, s }) => ({
            n,
            tag: s.speaker === 'employee' ? 'TECH' : 'SPEAKER ' + (s.speaker_label ?? '?'),
            text: s.text,
          }));
        const r = await aiCleanup(lines, AI_KEY);
        for (const n of r.drop) {
          segs[n].relevance = 'off_topic';
          segs[n].relevance_by = 'ai';
        }
        await admin.from('model_runs').insert({
          tenant_id: rec.tenant_id,
          interaction_id: rec.interaction_id,
          task: 'transcript_cleanup',
          model: r.model,
          input_ref: { recording_id: rid, lines: lines.length },
          output: { off_topic_lines: [...r.drop] },
          latency_ms: Date.now() - t1,
          cost_usd: cleanupCost(r.model, r.inputTokens, r.outputTokens),
        });
      } catch (e) {
        console.error('ai cleanup', rid, CLEANUP_MODEL, e);
      } // the transcript is still saved without it
    }
    await admin
      .from('recordings')
      .update({
        audio_quality: {
          speakers,
          background_lines: segs.filter(s => s.relevance === 'background').length,
          off_topic_lines: segs.filter(s => s.relevance === 'off_topic').length,
          levels: timeline != null,
        },
      })
      .eq('id', rid);
    await admin.from('transcript_segments').delete().eq('recording_id', rid).eq('source', 'server_final');
    for (let i = 0; i < segs.length; i += 500) {
      const batch = segs.slice(i, i + 500).map((s, k) => ({
        ...s,
        interaction_id: rec.interaction_id,
        recording_id: rid,
        tenant_id: rec.tenant_id,
        source: 'server_final',
        client_ref: `${rid}:f:${i + k}`,
      }));
      const ins = await admin.from('transcript_segments').insert(batch);
      if (ins.error) throw new Error(ins.error.message);
    }
    const secs = (dg?.metadata?.duration as number) || 0;
    await admin.from('model_runs').insert({
      tenant_id: rec.tenant_id,
      interaction_id: rec.interaction_id,
      task: 'transcribe_diarize',
      model: 'deepgram:' + DG_MODEL,
      model_version: dg?.metadata?.model_info
        ? Object.values(dg.metadata.model_info as Record<string, { version?: string }>)[0]?.version
        : null,
      input_ref: { recording_id: rid, path: fullPath, keyterms: terms.length },
      output: { segments: segs.length, employee_speaker: employee, duration_s: secs, speakers },
      latency_ms: Date.now() - t0,
      cost_usd: +((secs / 60) * 0.0043).toFixed(5),
    });
    await admin.from('recordings').update({ status: 'transcribed', error: null }).eq('id', rid);
    // score the visit again from the full recording (same rules as the apps; function "rescore")
    await fetch(URL_ + '/functions/v1/rescore', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ interaction_id: rec.interaction_id }),
    })
      .then(r => r.ok || console.error('rescore', r.status))
      .catch(e => console.error('rescore', e));
    await admin.from('events').insert({
      tenant_id: rec.tenant_id,
      type: 'transcript.final_ready',
      entity: 'recordings',
      entity_id: rid,
      interaction_id: rec.interaction_id,
      payload: { segments: segs.length, duration_ms: Math.round(secs * 1000) },
    });
    // post-call summary and follow-up draft from the full transcript (function "followup"; it writes the
    // summary again if one was already written from the phone's live text). Off without the Claude key.
    if (AI_KEY && (await outsideAI(rec.tenant_id)))
      bg(
        fetch(URL_ + '/functions/v1/followup', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'summarize', interaction_id: rec.interaction_id }),
        })
          .then(r => r.text())
          .catch(e => console.error('followup', rid, e))
      );
  } catch (e) {
    console.error('finalize', rid, e);
    await admin
      .from('recordings')
      .update({ status: 'failed', error: String((e as Error)?.message || e) })
      .eq('id', rid);
  }
}

async function liveTranscribe(
  rec: { id: string; interaction_id: string; tenant_id: string },
  seq: number,
  startMs: number,
  bytes: Uint8Array
) {
  try {
    const dg = await deepgram(bytes, 'audio/aac', await keytermsFor(rec.tenant_id, rec.interaction_id));
    const segs = buildSegments(dg?.results?.utterances || [], {
      offsetMs: startMs,
      employee: null,
      engine: 'deepgram:' + DG_MODEL,
    });
    if (!segs.length) return;
    await admin.from('transcript_segments').upsert(
      segs.map((s, k) => ({
        ...s,
        interaction_id: rec.interaction_id,
        recording_id: rec.id,
        tenant_id: rec.tenant_id,
        source: 'server_live',
        client_ref: `${rec.id}:l:${seq}:${k}`,
      })),
      { onConflict: 'interaction_id,source,client_ref', ignoreDuplicates: true }
    );
  } catch (e) {
    console.error('live', rec.id, seq, e);
  }
}

// The words to listen for on this visit: company list, the process's price book and the visit's trades (vocab.ts).
// Cached 5 minutes per visit: live mode asks every 30 seconds.
const termCache = new Map<string, { at: number; terms: string[] }>();
async function keytermsFor(tenantId: string, interactionId: string): Promise<string[]> {
  const hit = termCache.get(interactionId);
  if (hit && Date.now() - hit.at < 300000) return hit.terms;
  let terms: string[] = [];
  try {
    const [{ data: t }, { data: i }] = await Promise.all([
      admin.from('tenants').select('settings').eq('id', tenantId).maybeSingle(),
      admin.from('interactions').select('process_version_id, field_data').eq('id', interactionId).maybeSingle(),
    ]);
    const pv = i?.process_version_id
      ? (await admin.from('process_versions').select('definition').eq('id', i.process_version_id).maybeSingle()).data
      : null;
    const visitType = i?.field_data?.job?.booked ?? null;
    terms = buildKeyterms({
      company: t?.settings?.vocabulary,
      process: pv?.definition,
      trades: tradesFor(pv?.definition, visitType),
    });
  } catch (e) {
    console.error('keyterms', interactionId, e);
    terms = buildKeyterms({});
  }
  termCache.set(interactionId, { at: Date.now(), terms });
  if (termCache.size > 500) termCache.delete(termCache.keys().next().value!);
  return terms;
}
function dgQuery(terms: string[]) {
  return addKeyterms(
    new URLSearchParams({
      model: DG_MODEL,
      smart_format: 'true',
      punctuate: 'true',
      diarize: 'true',
      utterances: 'true',
      language: 'en-US',
    }),
    terms,
    DG_MODEL
  );
}

// deno-lint-ignore no-explicit-any
async function deepgram(body: Uint8Array, type: string, terms: string[] = []): Promise<any> {
  const q = dgQuery(terms);
  const r = await fetch('https://api.deepgram.com/v1/listen?' + q, {
    method: 'POST',
    headers: { Authorization: 'Token ' + DG_KEY, 'Content-Type': type },
    body: body as BufferSource,
  });
  if (!r.ok) throw new Error('transcription ' + r.status + ': ' + (await r.text()).slice(0, 300));
  return await r.json();
}

// deno-lint-ignore no-explicit-any
async function deepgramUrl(url: string, terms: string[] = []): Promise<any> {
  const q = dgQuery(terms);
  const r = await fetch('https://api.deepgram.com/v1/listen?' + q, {
    method: 'POST',
    headers: { Authorization: 'Token ' + DG_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!r.ok) throw new Error('transcription ' + r.status + ': ' + (await r.text()).slice(0, 300));
  return await r.json();
}

// ---------- sweep: nothing stays stuck ----------
// Runs every 10 minutes (.github/workflows/sweep-recordings.yml). Transcribes at most 2 recordings per run, one
// after the other, so a run stays inside the function's time limit; the rest wait for the next run.
async function sweep(req: Request) {
  if ((req.headers.get('Authorization') || '') !== 'Bearer ' + SERVICE) return json({ error: 'not allowed' }, 403);
  const { data: rows, error } = await admin.rpc('recordings_to_sweep');
  if (error) return json({ error: error.message }, 500);
  const plan = sweepPlan((rows || []) as SweepRow[]);
  const done: { id: string; do: string; why: string; ok?: boolean }[] = [];
  let runs = 0;
  for (const a of plan) {
    if (a.do === 'waiting') {
      await admin
        .from('recordings')
        .update({ error: 'Waiting for the phone: ' + a.why })
        .eq('id', a.id);
      done.push(a);
      continue;
    }
    if (a.do === 'no_audio') {
      await admin
        .from('recordings')
        .update({ status: 'failed', error: 'No audio arrived from the phone' })
        .eq('id', a.id);
      done.push(a);
      continue;
    }
    if (runs >= 2) continue;
    runs++;
    if (a.do === 'close') {
      const row = (rows as SweepRow[]).find(r => r.id === a.id)!;
      await admin
        .from('recordings')
        .update({
          status: 'uploading',
          chunks_expected: row.chunks_received,
          ended_at: new Date().toISOString(),
          error: 'The phone never sent the end of the recording; transcribed what arrived',
        })
        .eq('id', a.id);
      await finalize(a.id);
    } else await finalize(a.id, a.force);
    const { data: after } = await admin.from('recordings').select('status').eq('id', a.id).maybeSingle();
    done.push({ ...a, ok: after?.status === 'transcribed' || (!DG_KEY && after?.status === 'uploaded') });
  }
  return json({
    ok: true,
    open: (rows || []).length,
    actions: done,
    deferred: plan.filter(a => a.do === 'finalize' || a.do === 'close').length - runs,
  });
}

// ---------- raw audio retention ----------
async function purge(req: Request) {
  if ((req.headers.get('Authorization') || '') !== 'Bearer ' + SERVICE) return json({ error: 'not allowed' }, 403);
  const { data: rows, error } = await admin.rpc('expired_recordings');
  if (error) return json({ error: error.message }, 500);
  let removed = 0;
  for (const r of rows || []) {
    const prefix = `${r.tenant_id}/${r.interaction_id}/${r.recording_id}`;
    const { data: files } = await admin.storage.from(BUCKET).list(prefix, { limit: 1000 });
    const paths = (files || []).map(f => `${prefix}/${f.name}`);
    if (paths.length) await admin.storage.from(BUCKET).remove(paths);
    await admin.from('audio_chunks').delete().eq('recording_id', r.recording_id);
    await admin
      .from('recordings')
      .update({ status: 'deleted', full_path: null, error: 'audio deleted after retention period' })
      .eq('id', r.recording_id);
    removed++;
  }
  // photos no scorecard shows anymore (migration 036): a deleted customer or visit, or another photo was picked
  const { data: photos } = await admin.rpc('unused_photos');
  let photosRemoved = 0;
  if (photos && photos.length) {
    const gone = await admin.storage.from('media').remove(photos);
    if (!gone.error) {
      await admin.rpc('photos_deleted', { p_paths: photos });
      photosRemoved = photos.length;
    }
  }
  return json({ ok: true, removed, photosRemoved });
}
