# Plugging the AI into Whole-Home Coach

For Dr. Gaffar's team. Everything a pod produces lands in one Postgres database (Supabase), in a fixed shape, with an event feed. The AI reads from it and writes back to it. Nothing in the apps needs to change for the AI to start working.

## 1. The record of one conversation

One **interaction** = one customer conversation (in-home visit, sales consult, inbound call, outbound call). Everything else hangs off it.

| Table | What it holds | Written by |
|---|---|---|
| `interactions` | who, which customer/job, track (`tech`, `sales`, `csr`, `outbound`), process version, state, start/end, outcome, sold amount, full field record (`field_data`) | phone |
| `consent_events` | every consent decision (granted / declined / revoked), method, who agreed, state, exact words read. Append-only | phone |
| `recordings` + `audio_chunks` | the audio: one continuous AAC stream (16 kHz mono) per recording, uploaded in 30 s chunks; `full_path` = joined file in Storage bucket `recordings`; `gaps` = interruptions (phone calls) | recording function |
| `transcript_segments` | timed text. `source`: `device_live` (phone, screen on), `server_live` (each chunk, ~1 min late, also screen off), `server_final` (whole call, speaker labels, **the record of truth**). `speaker`: `employee` / `customer` / `unknown`; `start_ms` from the start of the recording; `words` with timings; `tone` (`emphatic`, `raised pitch`) from loudness and pitch. **`relevance`**: `conversation` / `background` / `off_topic` (TV, radio, other rooms; see docs/BACKGROUND_NOISE.md): **use only `conversation` rows for coaching, scoring and training**. `level_db`: loudness on the phone | phone, recording function |
| `step_events` | process steps entered, completed, missed (by rule or AI), guided back by the leader | phone |
| `checklist_results` | latest value of every check, reading, choice, text and photo, with pass/fail, unit, ServiceTitan field | phone |
| `coach_events` | live cues, triggers, questions to Coach, AI answers, escalations, leader messages, discount approvals | phone, leader, **AI** |
| `priorities` | what matters most to the customer, ranked, with quotes | phone (rule), **AI** |
| `options` | solutions presented, prices, which one was chosen | phone |
| `scores` | scorecards (`sales_100`, `compliance`, `process_adherence`, `leader`, yours) with line items, strengths, improvements | phone (rule), leader, **AI** |
| `insights` | follow-up actions, communication plan, marketing segment, quotes, objections, buying signals, summary | **AI** |
| `notes` | coaching notes | leader |
| `model_runs` | every AI call: task, model, version, what it read (ids), output, latency, cost | **AI** (and transcription) |
| `events` | append-only feed of everything above that matters | database triggers |

Company structure: `tenants` (company) > `business_units` > `teams` (a pod) > `members` (person, role). Every row carries `tenant_id`.

Full definitions, with comments: `backend/supabase/migrations/20261209000001_pod_core.sql`.

### The whole conversation as one JSON document

```sql
select interaction_bundle('<interaction id>');                 -- best transcript available
select interaction_bundle('<interaction id>', 'server_final');  -- a specific transcript source
```

Returns `{"schema": "podcoach.interaction.v1", interaction, field_data, employee, customer, process, consent, recordings, transcript, steps, checklist, coach, priorities, options, scores, insights, notes}`. This is the unit to feed a model, and what the console's "Download record (JSON)" gives you.

## 2. Knowing when something happened: `events`

| `type` | When |
|---|---|
| `interaction.started` / `interaction.completed` / `interaction.abandoned` | visit starts / ends |
| `consent.recorded` | any consent decision |
| `recording.started` / `.uploading` / `.uploaded` / `.processing` / `.transcribed` / `.failed` | audio pipeline |
| `transcript.final_ready` | full transcript with speakers is in: **the main trigger for post-call AI** |
| `coach.event` | any coach event (a tech's question is `kind = 'question'`) |
| `step.flagged` | a step was missed or the leader guided the tech back |
| `score.created` | a score was written |
| `process.published` | a leader published a new process version |

Three ways to consume it, pick one:

1. **Realtime** (lowest latency, for live coaching): subscribe to inserts on `events`, `transcript_segments` or `coach_events` with the Supabase client and the service role key.
2. **Database Webhook** (Supabase Dashboard > Database > Webhooks): POST each new `events` row to your service's URL.
3. **Polling**: `select * from events where id > :last_id order by id limit 500`, keep `last_id`.

## 3. Writing results back

Use the **service role key** (server side only; never in an app). Always set `actor = 'ai'` / `source = 'ai'` / `scored_by = 'ai'` and log the call in `model_runs`, then reference it with `model_run_id`.

- **Live answer or cue to the tech**: insert into `coach_events` (`interaction_id`, `kind` = `ai_answer` or `cue`, `actor` = `ai`, `text`, `confidence` 0..1, `client_ref` = null). The phone running that visit shows it within about a second (it listens on Realtime for AI rows of its own visit). Answer a tech's question by watching for `coach_events` with `kind = 'question'`.
- **Escalate to the leader**: `coach_events` with `kind = 'escalation'`, `actor = 'ai'`, reason in `payload`.
- **Missed step caught**: `step_events` with `event = 'missed'`, `actor = 'ai'`, `detail = {"what": "..."}`.
- **Post-call score**: `scores` (`scorecard` = your name, e.g. `ai_sales_v1`, `total`, `max`, `items`, `strengths`, `improvements`, `scored_by = 'ai'`). One row per interaction, scorecard and scorer (re-running replaces it with an upsert).
- **Follow-up, communication, marketing**: `insights` rows (`kind` as listed above, `payload` JSON of your design; please keep a `"v"` version key in it).
- **Customer priorities**: `priorities` with `source = 'ai'`.
- **Better background filtering**: update `relevance` / `relevance_by` on `server_final` rows (or call `set_segment_relevance`). Per-speaker numbers are in `recordings.audio_quality`, the loudness record in `audio_chunks.levels`.
- **Better speaker labels**: update `transcript_segments.speaker` on `server_final` rows. The default guess is "whoever reads the recording disclosure is the employee".

## 4. Audio and transcripts

- Audio: Storage bucket `recordings`, path `<tenant_id>/<interaction_id>/<recording_id>/full.aac` (chunks next to it). Download with the service role, or create a signed URL.
- Default transcription: Deepgram Nova-3 pre-recorded with diarization ($0.0043 per audio minute at list price, December 2026), in the `recording` Edge Function. It is a swappable step: to use your own model (Whisper, etc.), leave `DEEPGRAM_API_KEY` unset, listen for `recording.uploaded`, transcribe `full_path`, and insert `transcript_segments` with `source = 'server_final'`, then insert an `events` row `transcript.final_ready`. `LIVE_TRANSCRIBE=off` turns off the per-chunk live pass (halves transcription cost; the leader then sees text live only while the phone screen is on).

## 5. Data rules (from the commercial SaaS plan)

- **Silos**: Row Level Security on every table; nobody signed in can read another company's rows. The service role bypasses RLS: your service must itself filter by `tenant_id` and must never mix companies' data in one prompt or one tenant model.
- **Tenant coach**: a company's own coach may learn from its own data when `tenants.ai_tenant_coach` is true.
- **Shared model**: only data from companies with `tenants.ai_shared_learning = true`, de-identified (names, addresses, phone numbers, emails, prices tied to a person removed), copied into a separate learning store. Never train on raw rows.
- **Consent**: use audio and transcripts only from interactions whose latest `consent_events.decision` is `granted`, and only up to a `revoked` row's `offset_ms`.
- **Voice**: answers are written in the sales leader's style; never imitate or synthesize a real person's voice.

## 6. Where things run

| Piece | Where |
|---|---|
| Database, sign-in, file storage, realtime | Supabase (Postgres 15+) |
| Audio intake and transcription | Supabase Edge Function `recording` (`backend/supabase/functions/recording`) |
| Field app | iOS and Android (Capacitor 9, native recorder plugin `mobile/plugins/pod-recorder`); same code also runs in a browser |
| Leader console | browser (static site) |
| Live link phone to console | encrypted MQTT relay today (`js/relay.js`); the database's Realtime can replace it |
| AI services | yours: anywhere that can reach Supabase with the service role key |
