# Whole-Home Coach backend (Supabase)

One Supabase project holds everything: the Postgres database, sign-in, audio storage, realtime updates, and the `recording` function that receives audio from the phones and makes transcripts.

```
backend/
  supabase/migrations/20261209000001_pod_core.sql        tables, security (Row Level Security), event feed
  supabase/migrations/20261209000002_learning_store.sql  customer data separation, redaction, learning store, audio retention
  supabase/functions/recording/                          audio intake, joining chunks, transcription, retention purge
  supabase/seed/pilot_company.sql                        the pilot company, its two pods and people (fill in names)
  tests/                                                 security and privacy tests (run on every pull request)
```

Read next: [AI integration](../docs/AI_INTEGRATION.md) · [Customer data and AI training](../docs/DATA_PRIVACY.md) · [Recording and consent](../docs/RECORDING_AND_CONSENT.md)

## One-time setup (about 20 minutes, Garrett)

1. **Create the project.** supabase.com > New project. Name `pod-coach`, region US West (or nearest), a strong database password (save it). Plan: Pro ($25/month) for the pilot, so the project never pauses and backups are on.
2. **Email sign-in with a code.** Authentication > Emails > Templates. In both **Magic Link** and **Confirm signup**, make the body:
   ```
   <h2>Your Whole-Home Coach code</h2><p>Enter this code in the app: <b>{{ .Token }}</b></p><p>It expires in 15 minutes.</p>
   ```
   Then Authentication > Emails > SMTP: connect a sender (for example Resend, free for this volume). Supabase's built-in sender only allows a few emails an hour.
3. **Tell GitHub how to deploy.** In the GitHub repository: Settings > Secrets and variables > Actions > New repository secret, add:
   - `SUPABASE_ACCESS_TOKEN`: supabase.com > your avatar > Access Tokens > Generate
   - `SUPABASE_PROJECT_REF`: the id in the project URL (`https://<this part>.supabase.co`)
   - `SUPABASE_DB_PASSWORD`: from step 1
   - `DEEPGRAM_API_KEY` (optional but recommended): console.deepgram.com > API Keys. New accounts get $200 of free credit
   - `DIGEST_EMAIL_FROM` and `CONSOLE_URL` (optional): the sender address for the 6 AM review email to pod leaders (uses `RESEND_API_KEY`; falls back to `HEALTH_EMAIL_FROM`) and the console's web address, so each call in the email is a link
   - `ANTHROPIC_API_KEY` (optional but recommended): console.anthropic.com > API Keys. Turns on the post-call summary and follow-up draft (a few cents a visit) and marks TV, radio and side talk in transcripts. Without it both stay off and nothing breaks. `SUMMARY_MODEL` (optional) picks the summary model; the default is `claude-sonnet-5-5`. The same key turns on the coach drafts on the live monitor (`COPILOT_MODEL`, default `claude-sonnet-5-5`)
   - `RESEND_API_KEY`, `HEALTH_EMAIL_TO`, `HEALTH_EMAIL_FROM` (optional): the daily health email
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Project Settings > API): only for the daily audio clean-up
   Then Actions > **deploy-backend** > Run workflow. It creates every table, deploys the functions and copies the optional keys to Supabase. It runs again by itself whenever the backend changes. It uses Supabase CLI 3.5.0 (pinned in the workflow), which needs `db push --remote` and a yes for every change to the hosted project; the workflow gives both. Until the first three secrets are set, the run passes with the note "Supabase secrets are not set yet; skipping deploy" and changes nothing.
4. **Add the company and pods.** Supabase > SQL Editor: paste `supabase/seed/pilot_company.sql` with the real names, emails and states filled in, and run it once. Later, leaders add people from the console's Team tab.
5. **Send Claude the Project URL and the anon public key** (Project Settings > API). They are safe to put in the apps (the database decides who sees what) and go into `field-app/js/config.js` and `leader-console/js/config.js`.

## Costs at pilot size

Two pods of about 6 people, about 4 recorded hours per person per working day, roughly 1,000 recorded hours a month:

| Item | Estimate |
|---|---|
| Supabase Pro | $25/month base; ~15 GB of new audio a month is inside the 100 GB included for the first months, then $0.021/GB |
| Full transcript with speakers (Deepgram Nova-3, $0.0043/min list price, Dec 2026) | about $260/month |
| Live server text while the screen is off (same rate, each chunk) | off by default (pilot keeps costs down). `supabase secrets set LIVE_TRANSCRIBE=on` adds about another $260/month; the leader then also sees text within a minute while the phone screen is off |
| Post-call summary and follow-up draft (`ANTHROPIC_API_KEY`, Claude Sonnet 5.5 at low effort) | about $0.03-0.06 per hour-long visit |
| Post-call review (Claude Haiku 5.5) and transcript clean-up (Claude Haiku 5.5, was Opus) | under $0.01 each per hour-long visit |
| AI cleanup of background lines (optional, `ANTHROPIC_API_KEY`) | off unless the key is set; roughly $0.05-0.10 per hour-long visit |

Planning numbers from list prices, not quotes. Usage at your volume can be lower: many visits are shorter than 4 hours a day.

## How audio flows

1. The phone records AAC audio (16 kHz mono, about 14 MB an hour) in 30-second pieces and saves each one on the phone.
2. `POST /functions/v1/recording?action=start` (signed in) registers the recording with a one-time upload token, queued on the phone so recording can start with no signal.
3. `PUT ?action=chunk` uploads each piece with the token, in order, retrying until the server confirms. With the screen locked too.
4. `POST ?action=finish` gives the total. When every piece is in, the function joins them into `full.aac`, transcribes the whole call with speaker labels, writes `transcript_segments` (`server_final`), and fires `transcript.final_ready`.
5. Completing the visit and finishing the transcript each copy a de-identified version to the learning store automatically.

## Daily audio clean-up

`POST /functions/v1/recording?action=purge` with `Authorization: Bearer <service role key>` deletes raw audio older than each company's `retention_days_audio`. The `purge-audio` GitHub workflow calls it every night once the two secrets above are set.

## Tests

`tests/rls_test.sql` (each company and each pod sees only its own data, consent cannot be edited, processes publish correctly) `tests/learning_test.sql` (no customer data in the learning store, useful data kept) `tests/sweep_test.sql` (the recording sweep: only the scheduled job can list unfinished recordings) `tests/health_test.sql` (phone reports and check-ins: own rows only, pod and company scoping, report for the service role only) `tests/realtime_test.sql` (the live link's Realtime channel: only members of that company can join or send) `tests/vocabulary_test.sql` (transcript vocabulary: leaders set, everyone in the company reads, no company sees another's) `tests/rescore_test.sql` (only the server writes transcript scores; leader scores need a leader; best score order) and `tests/practice_test.sql` (practice scores: numbers and fixed labels only, own rows written from the sign-in, pod and company scoping) run on plain Postgres with `tests/supabase_stub.sql` first. GitHub runs them on every pull request.

## Which AI model does what (Part 20)

| Job | Default model | Setting (Supabase secret) |
|---|---|---|
| Post-call summary and follow-up draft | Claude Sonnet 5.5 | `SUMMARY_MODEL` |
| Coach drafts on the live monitor | Claude Sonnet 5.5 | `COPILOT_MODEL` |
| Transcript clean-up (TV, radio, side talk) | Claude Haiku 5.5 | `AI_CLEANUP_MODEL` |
| Post-call review (priorities, objections, scorecard...) | Claude Haiku 5.5 | `ANALYSIS_MODEL` |
| The practice homeowner (practice questions) | Claude Haiku 5.5 | `QUESTIONS_MODEL_PRACTICE` |
| The live next question on the iPad | Claude Haiku 5.5 | `QUESTIONS_MODEL` |

The refusal fallback setting is only sent to Sonnet or Opus.

## Switching outside AI off for a company

Some companies do not allow their data to go to outside AI providers. In the Supabase SQL editor:

```sql
update public.tenants set outside_ai = false where slug = 'the-company-slug';
```

Nothing of that company then goes to Claude or Deepgram (no summary, review, coach drafts, server transcription or clean-up); audio is still stored and the phone's own coaching still works. Set it back with `true`. Company admins cannot change it from the app.
