-- =====================================================================
-- Whole-Home Coach core database (Supabase / Postgres 15+)
-- ---------------------------------------------------------------------
-- One row per real-world thing, every row carries tenant_id, and Row
-- Level Security keeps each company (tenant) in its own silo.
--
-- The heart of it is the INTERACTION: one customer conversation (an
-- in-home visit, a sales consult, an inbound or outbound call). Every
-- other record hangs off it:
--
--   interaction ─┬─ consent_events        who agreed to recording, how, when
--                ├─ recordings ── audio_chunks   the full audio, uploaded in pieces
--                ├─ transcript_segments   timed text with speaker labels
--                ├─ step_events           process steps entered / done / missed
--                ├─ checklist_results     every check, reading, choice, photo
--                ├─ coach_events          live cues, AI answers, leader messages
--                ├─ priorities            what matters most to the customer
--                ├─ options               the solutions presented and chosen
--                ├─ scores                scorecards (sales 100, compliance, ...)
--                ├─ insights              follow-up, communication, marketing
--                ├─ notes                 free text from tech or leader
--                └─ integration_syncs     ServiceTitan pushes and replies
--
-- events     : append-only log of everything that happened (the AI's feed)
-- model_runs : what each AI model was given and what it returned
--
-- AI integration: read docs/AI_INTEGRATION.md. Short version: subscribe
-- to `events` (Realtime, webhook or polling by id), call
-- interaction_bundle(id) for the whole conversation as one JSON
-- document, and write results back to coach_events, scores, insights,
-- priorities and model_runs with the service role.
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists private;   -- helper functions, not exposed through the API

-- ---------------------------------------------------------------------
-- Companies, structure and people
-- ---------------------------------------------------------------------
create table public.tenants (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  slug          text unique not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  plan          text not null default 'pilot',
  -- states the company works in (two-letter). Drives the consent rule.
  states        text[] not null default '{}',
  -- data-use settings agreed in the master agreement (see commercial SaaS plan)
  ai_tenant_coach      boolean not null default true,   -- the company's own coach learns from its data
  ai_shared_learning   boolean not null default false,  -- de-identified data may train the shared base model
  retention_days_audio integer not null default 730,
  settings      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create table public.business_units (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now()
);

-- A pod is a team: one leader, 4 to 6 reps or techs.
create table public.teams (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  business_unit_id uuid references public.business_units(id) on delete set null,
  name             text not null,
  kind             text not null default 'pod' check (kind in ('pod','team')),
  tracks           text[] not null default '{tech,sales}',
  -- live link channel code (the console and phones of this pod share it)
  pod_code         text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
  created_at       timestamptz not null default now()
);

-- Everyone who signs in. user_id is filled in the first time the person
-- signs in with the email the leader or admin added (see link_member_on_signup).
create table public.members (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  team_id    uuid references public.teams(id) on delete set null,
  user_id    uuid unique,                       -- auth.users.id
  email      text not null,
  full_name  text not null,
  role       text not null check (role in ('tech','sales','csr','agent','lead','manager','admin','analyst','platform')),
  phone      text,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);
create index on public.members (team_id);
create index on public.members (lower(email));

-- ---------------------------------------------------------------------
-- Processes the leader builds (versioned; a version is never edited)
-- ---------------------------------------------------------------------
create table public.process_templates (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  track       text not null check (track in ('tech','sales','csr','outbound')),
  name        text not null,
  client_ref  text,                     -- the console's own template id
  draft       jsonb,                    -- work in progress in the builder
  archived    boolean not null default false,
  created_by  uuid references public.members(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, client_ref)
);

create table public.process_versions (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  template_id  uuid not null references public.process_templates(id) on delete cascade,
  track        text not null check (track in ('tech','sales','csr','outbound')),
  version      integer not null,
  definition   jsonb not null,          -- steps, items, triggers: exactly what the phones run
  team_id      uuid references public.teams(id) on delete cascade,  -- null = whole company
  is_active    boolean not null default false,
  published_by uuid references public.members(id),
  published_at timestamptz not null default now(),
  unique (template_id, version)
);
-- one active version per track per team (null team = company default)
create unique index process_versions_one_active
  on public.process_versions (tenant_id, track, coalesce(team_id,'00000000-0000-0000-0000-000000000000'::uuid))
  where is_active;

-- ---------------------------------------------------------------------
-- Customers and conversations
-- ---------------------------------------------------------------------
create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  external_ref  text,                   -- ServiceTitan customer id
  name          text not null,
  phone         text,
  email         text,
  address       text,
  city          text,
  state         text,
  postal_code   text,
  marketing_opt_in boolean,
  created_at    timestamptz not null default now(),
  unique (tenant_id, external_ref)
);

create table public.interactions (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants(id) on delete cascade,
  client_ref         text not null,     -- made on the phone; makes offline retries safe (idempotent)
  team_id            uuid references public.teams(id) on delete set null,
  member_id          uuid not null references public.members(id),
  customer_id        uuid references public.customers(id) on delete set null,
  track              text not null check (track in ('tech','sales','csr','outbound')),
  kind               text not null default 'in_home_visit'
                     check (kind in ('in_home_visit','sales_consult','inbound_call','outbound_call')),
  external_job_id    text,              -- ServiceTitan job or booking id
  process_version_id uuid references public.process_versions(id),
  process_snapshot   jsonb,             -- name/version/publishedAt as the phone ran it
  status             text not null default 'in_progress'
                     check (status in ('scheduled','in_progress','completed','abandoned')),
  location_state     text,              -- two-letter state of the customer, drives consent rule
  scheduled_at       timestamptz,
  started_at         timestamptz,
  ended_at           timestamptz,
  outcome            text,              -- sold / not sold / booked / follow-up ...
  sold_amount        numeric(12,2),
  summary            text,
  field_data         jsonb not null default '{}'::jsonb, -- the phone's full visit record (answers, chosen option...)
  app_version        text,
  device             jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tenant_id, client_ref)
);
create index on public.interactions (tenant_id, started_at desc);
create index on public.interactions (member_id, started_at desc);
create index on public.interactions (team_id, started_at desc);

-- Recording consent. Append-only: a change of mind is a new row.
create table public.consent_events (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  interaction_id   uuid not null references public.interactions(id) on delete cascade,
  member_id        uuid references public.members(id),
  decision         text not null check (decision in ('granted','declined','revoked')),
  method           text not null check (method in ('verbal_on_recording','verbal','on_screen_signature','written','prerecorded_disclosure')),
  parties          text[] not null default '{}',      -- who agreed (names as said)
  all_parties      boolean not null default false,     -- tech confirmed everyone present agreed
  state            text,
  all_party_state  boolean,                            -- state requires every party's consent
  script_version   text,
  disclosure_text  text,                               -- exact words shown to the tech
  signature_path   text,                               -- storage path if signed on screen
  recording_id     uuid,                               -- set when the consent was captured on the recording
  offset_ms        integer,                            -- where in the recording
  at               timestamptz not null default now()
);
create index on public.consent_events (interaction_id, at);

-- ---------------------------------------------------------------------
-- Audio
-- ---------------------------------------------------------------------
-- One recording = one continuous AAC (ADTS) stream for an interaction,
-- uploaded in numbered chunks that join byte-for-byte into the full file.
create table public.recordings (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants(id) on delete cascade,
  interaction_id    uuid not null references public.interactions(id) on delete cascade,
  member_id         uuid not null references public.members(id),
  client_ref        text not null,
  status            text not null default 'recording'
                    check (status in ('recording','uploading','uploaded','processing','transcribed','failed','deleted')),
  source            text not null check (source in ('native_ios','native_android','web')),
  codec             text not null default 'aac_adts',
  sample_rate       integer not null default 16000,
  channels          smallint not null default 1,
  bitrate           integer,
  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  duration_ms       integer,
  chunks_expected   integer,            -- set when recording stops
  chunks_received   integer not null default 0,
  bytes_received    bigint not null default 0,
  full_path         text,               -- storage path of the joined file
  gaps              jsonb not null default '[]'::jsonb, -- [{at, ms, reason}] interruptions (phone call, Siri, mic lost)
  error             text,
  created_at        timestamptz not null default now(),
  unique (tenant_id, client_ref)
);
create index on public.recordings (interaction_id);

-- Per-recording upload secret (sha256 of a token the phone made). Lets the phone keep uploading
-- with the screen locked and no fresh sign-in. RLS on, no policies: only the server reads it.
create table public.recording_secrets (
  recording_id      uuid primary key references public.recordings(id) on delete cascade,
  upload_token_hash text not null,
  created_at        timestamptz not null default now()
);

create table public.audio_chunks (
  recording_id uuid not null references public.recordings(id) on delete cascade,
  seq          integer not null check (seq >= 0),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  storage_path text not null,
  bytes        integer not null,
  sha256       text not null,
  start_ms     integer,
  duration_ms  integer,
  received_at  timestamptz not null default now(),
  primary key (recording_id, seq)
);

-- ---------------------------------------------------------------------
-- Transcript
-- ---------------------------------------------------------------------
-- source: device_live  = phone's on-device model while the screen was on
--         server_live  = server transcribed each chunk as it arrived (minutes late, also screen off)
--         server_final = whole recording after the call, with speaker labels (the record of truth)
create table public.transcript_segments (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  recording_id   uuid,                    -- recordings.id; not enforced: the phone may save live text before the recording is registered
  source         text not null check (source in ('device_live','server_live','server_final','manual')),
  start_ms       integer not null,       -- from the start of the recording (or of the visit for device_live)
  end_ms         integer not null,
  speaker        text not null default 'unknown' check (speaker in ('employee','customer','other','unknown')),
  speaker_label  text,                    -- raw label from the engine ("0", "1", ...)
  text           text not null,
  confidence     real,
  tone           text,                    -- emphatic / raised pitch (on-device loudness and pitch)
  words          jsonb,                   -- [{w, s, e, c}] word timings when the engine gives them
  engine         text,                    -- e.g. deepgram:nova-3, moonshine-base
  client_ref     text,
  created_at     timestamptz not null default now(),
  unique (interaction_id, source, client_ref)
);
create index on public.transcript_segments (interaction_id, source, start_ms);

-- ---------------------------------------------------------------------
-- What happened in the process
-- ---------------------------------------------------------------------
create table public.step_events (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  step_id        text not null,
  step_title     text,
  event          text not null check (event in ('entered','completed','skipped','returned','missed','guided_back')),
  actor          text not null default 'employee' check (actor in ('employee','ai','leader','rule')),
  detail         jsonb,
  at             timestamptz not null default now(),
  client_ref     text,
  unique (interaction_id, client_ref)
);
create index on public.step_events (interaction_id, at);

-- Latest value of every item in the process (check, reading, choice, text, photo).
create table public.checklist_results (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  step_id        text not null,
  item_id        text not null,
  label          text,
  kind           text,                    -- check / reading / choice / text / photo / task
  value          jsonb,
  passed         boolean,
  unit           text,
  required       boolean,
  st_field       text,                    -- ServiceTitan field it maps to
  media_path     text,                    -- storage path for photos
  updated_at     timestamptz not null default now(),
  unique (interaction_id, step_id, item_id)
);

create table public.coach_events (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid references public.interactions(id) on delete cascade,
  member_id      uuid references public.members(id),
  kind           text not null check (kind in ('cue','trigger','question','ai_answer','escalation','leader_message',
                                                'guide_back','discount_request','discount_approval','missed_step','commitment')),
  actor          text not null check (actor in ('employee','ai','leader','rule')),
  text           text,
  payload        jsonb,
  confidence     real,
  model_run_id   uuid,
  at             timestamptz not null default now(),
  client_ref     text,
  unique (interaction_id, client_ref)
);
create index on public.coach_events (interaction_id, at);

-- What the customer cares about most (from repetition, emphasis, words)
create table public.priorities (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  topic          text not null,
  weight         real,
  rank           smallint,
  evidence       jsonb,                   -- [{text, at, tone}]
  source         text not null default 'rule' check (source in ('rule','ai','employee')),
  created_at     timestamptz not null default now(),
  unique (interaction_id, topic, source)
);

-- Solutions presented (good / better / best ...)
create table public.options (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  position       smallint not null,
  title          text not null,
  price          numeric(12,2),
  items          jsonb,
  chosen         boolean not null default false,
  discount       numeric(12,2),
  unique (interaction_id, position)
);

create table public.scores (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  member_id      uuid references public.members(id),
  scorecard      text not null,           -- sales_100 / compliance / tech_visit / ...
  total          real,
  max            real,
  tier           text,
  items          jsonb,                   -- every line with points and reason
  strengths      text[],
  improvements   text[],
  scored_by      text not null check (scored_by in ('rule','ai','leader')),
  model_run_id   uuid,
  created_at     timestamptz not null default now(),
  unique (interaction_id, scorecard, scored_by)
);

-- Everything parsed out of the call for later use
create table public.insights (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  kind           text not null check (kind in ('followup_action','communication','marketing_segment','quote',
                                               'objection','buying_signal','risk','summary','other')),
  payload        jsonb not null,
  source         text not null default 'rule' check (source in ('rule','ai','employee','leader')),
  model_run_id   uuid,
  created_at     timestamptz not null default now()
);
create index on public.insights (interaction_id, kind);

create table public.notes (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid references public.interactions(id) on delete cascade,
  member_id      uuid references public.members(id),       -- author
  about_member_id uuid references public.members(id),      -- coaching note about someone
  kind           text not null default 'note' check (kind in ('note','coaching','followup','marketing')),
  text           text not null,
  created_at     timestamptz not null default now()
);

create table public.integration_syncs (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid references public.interactions(id) on delete cascade,
  system         text not null default 'servicetitan',
  status         text not null check (status in ('queued','sent','ok','failed','simulated')),
  request        jsonb,
  response       jsonb,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- AI
-- ---------------------------------------------------------------------
create table public.model_runs (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid references public.interactions(id) on delete cascade,
  task           text not null,           -- transcribe / diarize / coach_answer / score / extract_insights ...
  model          text not null,
  model_version  text,
  input_ref      jsonb,                   -- ids of what it read, not copies
  output         jsonb,
  latency_ms     integer,
  cost_usd       numeric(10,5),
  ok             boolean not null default true,
  error          text,
  created_at     timestamptz not null default now()
);

-- Append-only feed of everything that happened. The AI team subscribes to it.
create table public.events (
  id          bigint generated always as identity primary key,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  type        text not null,               -- e.g. interaction.completed, transcript.final_ready
  entity      text not null,               -- table name
  entity_id   text not null,
  interaction_id uuid,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index on public.events (tenant_id, id);
create index on public.events (type, id);

-- ---------------------------------------------------------------------
-- Helpers (security definer, so policies do not recurse)
-- ---------------------------------------------------------------------
create or replace function private.me() returns public.members
language sql stable security definer set search_path = public as $$
  select m.* from public.members m where m.user_id = auth.uid() and m.active limit 1
$$;
create or replace function private.my_tenant() returns uuid
language sql stable security definer set search_path = public as $$
  select tenant_id from public.members where user_id = auth.uid() and active limit 1
$$;
create or replace function private.my_member() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where user_id = auth.uid() and active limit 1
$$;
create or replace function private.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid() and active limit 1
$$;
create or replace function private.my_team() returns uuid
language sql stable security definer set search_path = public as $$
  select team_id from public.members where user_id = auth.uid() and active limit 1
$$;
-- Leaders see their own pod; managers, admins and analysts see the whole company.
-- For the apps: who am I (role) without reading the members table
create or replace function public.my_role() returns text language sql stable as $$ select private.my_role() $$;
create or replace function public.my_member() returns public.members language sql stable security definer set search_path = public as $$
  select m.* from public.members m where m.user_id = auth.uid() and m.active limit 1 $$;

create or replace function private.sees_company() returns boolean
language sql stable as $$ select coalesce(private.my_role() in ('manager','admin','analyst'), false) $$;
create or replace function private.is_leader() returns boolean
language sql stable as $$ select coalesce(private.my_role() in ('lead','manager','admin'), false) $$;

-- Can the signed-in person see this interaction?
create or replace function private.can_see(i_tenant uuid, i_member uuid, i_team uuid) returns boolean
language sql stable as $$
  select i_tenant = private.my_tenant() and (
         i_member = private.my_member()
      or private.sees_company()
      or (private.my_role() = 'lead' and i_team is not distinct from private.my_team())
  )
$$;
create or replace function private.can_see_interaction(iid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.interactions i where i.id = iid and private.can_see(i.tenant_id, i.member_id, i.team_id))
$$;
create or replace function private.owns_interaction(iid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.interactions i where i.id = iid and i.member_id = private.my_member())
$$;

-- Fill tenant_id from the interaction on every child row, so clients cannot set the wrong one.
create or replace function private.fill_tenant() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.interaction_id is not null then
    select tenant_id into new.tenant_id from public.interactions where id = new.interaction_id;
  elsif new.tenant_id is null then
    new.tenant_id := private.my_tenant();
  end if;
  return new;
end $$;

create or replace function private.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch before update on public.interactions for each row execute function private.touch();
create trigger touch before update on public.process_templates for each row execute function private.touch();

-- Interactions: tenant, member and team always come from the signed-in person.
create or replace function private.fill_interaction() returns trigger
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  if auth.uid() is null then return new; end if;   -- service role / server jobs set their own
  me := private.me();
  if me.id is null then raise exception 'not a member of any company'; end if;
  if tg_op = 'INSERT' then
    new.tenant_id := me.tenant_id;
    new.member_id := me.id;
    new.team_id   := coalesce(new.team_id, me.team_id);
  else
    new.tenant_id := old.tenant_id; new.member_id := old.member_id; new.client_ref := old.client_ref;
  end if;
  return new;
end $$;
create trigger fill before insert or update on public.interactions for each row execute function private.fill_interaction();

do $$
declare t text;
begin
  foreach t in array array['consent_events','recordings','audio_chunks','transcript_segments','step_events',
                           'checklist_results','coach_events','priorities','options','scores','insights','notes',
                           'integration_syncs','model_runs']
  loop
    if t <> 'audio_chunks' then
      execute format('create trigger fill_tenant before insert on public.%I for each row execute function private.fill_tenant()', t);
    end if;
  end loop;
end $$;

-- Member rows written by clients: tenant comes from the signed-in admin or leader.
create or replace function private.fill_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then new.tenant_id := private.my_tenant();
    else new.tenant_id := old.tenant_id; new.user_id := old.user_id; end if;
  end if;
  new.email := lower(trim(new.email));
  return new;
end $$;
create trigger fill before insert or update on public.members for each row execute function private.fill_member();

create or replace function private.fill_tenant_only() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then new.tenant_id := private.my_tenant(); else new.tenant_id := old.tenant_id; end if;
  end if;
  return new;
end $$;
create trigger fill before insert or update on public.teams for each row execute function private.fill_tenant_only();
create trigger fill before insert or update on public.business_units for each row execute function private.fill_tenant_only();
create trigger fill before insert or update on public.process_templates for each row execute function private.fill_tenant_only();
create trigger fill before insert or update on public.process_versions for each row execute function private.fill_tenant_only();
create trigger fill before insert or update on public.customers for each row execute function private.fill_tenant_only();

-- When someone signs in for the first time, link them to the member row with their email.
create or replace function private.link_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.members set user_id = new.id
   where lower(email) = lower(new.email) and user_id is null and active;
  return new;
end $$;
-- (trigger on auth.users is created below, guarded, because auth exists only on Supabase)

-- ---------------------------------------------------------------------
-- Event feed: write one events row for the things the AI cares about
-- ---------------------------------------------------------------------
create or replace function private.emit(p_tenant uuid, p_type text, p_entity text, p_id text, p_iid uuid, p_payload jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.events (tenant_id, type, entity, entity_id, interaction_id, payload)
  values (p_tenant, p_type, p_entity, p_id, p_iid, coalesce(p_payload,'{}'::jsonb))
$$;

create or replace function private.on_interaction() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform private.emit(new.tenant_id, 'interaction.started', 'interactions', new.id::text, new.id,
      jsonb_build_object('track', new.track, 'member_id', new.member_id, 'team_id', new.team_id, 'external_job_id', new.external_job_id));
  elsif new.status is distinct from old.status then
    perform private.emit(new.tenant_id, 'interaction.' || new.status, 'interactions', new.id::text, new.id,
      jsonb_build_object('track', new.track, 'outcome', new.outcome, 'sold_amount', new.sold_amount));
  end if;
  return null;
end $$;
create trigger emit after insert or update on public.interactions for each row execute function private.on_interaction();

create or replace function private.on_recording() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform private.emit(new.tenant_id, 'recording.started', 'recordings', new.id::text, new.interaction_id, jsonb_build_object('source', new.source));
  elsif new.status is distinct from old.status then
    perform private.emit(new.tenant_id, 'recording.' || new.status, 'recordings', new.id::text, new.interaction_id,
      jsonb_build_object('duration_ms', new.duration_ms, 'full_path', new.full_path, 'error', new.error));
  end if;
  return null;
end $$;
create trigger emit after insert or update on public.recordings for each row execute function private.on_recording();

create or replace function private.on_simple() returns trigger
language plpgsql security definer set search_path = public as $$
declare typ text := tg_argv[0];
begin
  perform private.emit(new.tenant_id, typ, tg_table_name, coalesce(to_jsonb(new)->>'id', ''), new.interaction_id,
    to_jsonb(new) - 'tenant_id' - 'words' - 'value');
  return null;
end $$;
create trigger emit after insert on public.consent_events  for each row execute function private.on_simple('consent.recorded');
create trigger emit after insert on public.coach_events    for each row execute function private.on_simple('coach.event');
create trigger emit after insert on public.scores          for each row execute function private.on_simple('score.created');
create trigger emit after insert on public.step_events     for each row when (new.event in ('missed','guided_back')) execute function private.on_simple('step.flagged');

-- ---------------------------------------------------------------------
-- Upload support (called by the ingest-audio Edge Function with the service role)
-- ---------------------------------------------------------------------
create or replace function public.register_chunk(p_recording uuid, p_seq int, p_path text, p_bytes int, p_sha text,
                                                 p_start_ms int, p_duration_ms int)
returns public.recordings language plpgsql security definer set search_path = public as $$
declare r public.recordings;
begin
  insert into public.audio_chunks (recording_id, seq, tenant_id, storage_path, bytes, sha256, start_ms, duration_ms)
  select p_recording, p_seq, tenant_id, p_path, p_bytes, p_sha, p_start_ms, p_duration_ms from public.recordings where id = p_recording
  on conflict (recording_id, seq) do update set storage_path = excluded.storage_path, bytes = excluded.bytes,
      sha256 = excluded.sha256, received_at = now();
  update public.recordings rr set
      chunks_received = (select count(*) from public.audio_chunks c where c.recording_id = p_recording),
      bytes_received  = (select coalesce(sum(bytes),0) from public.audio_chunks c where c.recording_id = p_recording)
   where rr.id = p_recording returning * into r;
  return r;
end $$;
revoke all on function public.register_chunk(uuid,int,text,int,text,int,int) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Publish a process from the console: new immutable version, made the active one for its track
-- (for the leader's own pod; managers and admins publish company-wide with p_team null).
-- ---------------------------------------------------------------------
create or replace function public.publish_process(p_client_ref text, p_track text, p_name text, p_definition jsonb, p_team uuid default null)
returns public.process_versions language plpgsql security invoker set search_path = public as $$
declare t public.process_templates; v public.process_versions; n int; team uuid := p_team;
begin
  if not private.is_leader() then raise exception 'only leaders, managers and admins publish processes'; end if;
  if private.my_role() = 'lead' then team := private.my_team(); end if;
  insert into public.process_templates (tenant_id, track, name, client_ref, draft, created_by)
  values (private.my_tenant(), p_track, p_name, p_client_ref, p_definition, private.my_member())
  on conflict (tenant_id, client_ref) do update set name = excluded.name, draft = excluded.draft, track = excluded.track
  returning * into t;
  select coalesce(max(version), 0) + 1 into n from public.process_versions where template_id = t.id;
  update public.process_versions set is_active = false
   where tenant_id = t.tenant_id and track = p_track and team_id is not distinct from team and is_active;
  insert into public.process_versions (tenant_id, template_id, track, version, definition, team_id, is_active, published_by)
  values (t.tenant_id, t.id, p_track, n, p_definition, team, true, private.my_member())
  returning * into v;
  perform private.emit(t.tenant_id, 'process.published', 'process_versions', v.id::text, null,
    jsonb_build_object('track', p_track, 'name', p_name, 'version', n, 'team_id', team));
  return v;
end $$;

-- ---------------------------------------------------------------------
-- One call for the whole conversation as JSON (for the AI and exports)
-- ---------------------------------------------------------------------
create or replace function public.interaction_bundle(p_id uuid, p_transcript_source text default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'schema', 'podcoach.interaction.v1',
    'interaction', to_jsonb(i) - 'field_data',
    'field_data', i.field_data,
    'employee', (select jsonb_build_object('id', m.id, 'name', m.full_name, 'role', m.role, 'team_id', m.team_id) from members m where m.id = i.member_id),
    'customer', (select to_jsonb(c) from customers c where c.id = i.customer_id),
    'process',  (select jsonb_build_object('id', pv.id, 'version', pv.version, 'track', pv.track, 'definition', pv.definition) from process_versions pv where pv.id = i.process_version_id),
    'consent',  coalesce((select jsonb_agg(to_jsonb(x) order by x.at) from consent_events x where x.interaction_id = i.id), '[]'),
    'recordings', coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at) from recordings x where x.interaction_id = i.id), '[]'),
    'transcript', coalesce((select jsonb_agg(jsonb_build_object('start_ms', s.start_ms, 'end_ms', s.end_ms, 'speaker', s.speaker,
                        'text', s.text, 'confidence', s.confidence, 'tone', s.tone, 'source', s.source) order by s.start_ms)
                     from transcript_segments s where s.interaction_id = i.id
                      and s.source = coalesce(p_transcript_source,
                          (select s2.source from transcript_segments s2 where s2.interaction_id = i.id
                            order by case s2.source when 'server_final' then 0 when 'manual' then 1 when 'server_live' then 2 else 3 end limit 1))), '[]'),
    'steps',      coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.at) from step_events x where x.interaction_id = i.id), '[]'),
    'checklist',  coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.step_id, x.item_id) from checklist_results x where x.interaction_id = i.id), '[]'),
    'coach',      coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.at) from coach_events x where x.interaction_id = i.id), '[]'),
    'priorities', coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.rank) from priorities x where x.interaction_id = i.id), '[]'),
    'options',    coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.position) from options x where x.interaction_id = i.id), '[]'),
    'scores',     coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id') from scores x where x.interaction_id = i.id), '[]'),
    'insights',   coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id') from insights x where x.interaction_id = i.id), '[]'),
    'notes',      coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.created_at) from notes x where x.interaction_id = i.id), '[]')
  )
  from interactions i where i.id = p_id
$$;

-- Handy list for the console
create or replace view public.interaction_list with (security_invoker = true) as
select i.id, i.tenant_id, i.team_id, i.member_id, m.full_name as employee, i.track, i.kind, i.status, i.started_at, i.ended_at,
       i.outcome, i.sold_amount, i.external_job_id, i.location_state,
       coalesce(c.name, i.field_data->'job'->>'home') as customer,
       (select r.status from recordings r where r.interaction_id = i.id order by r.started_at desc limit 1) as recording_status,
       (select r.duration_ms from recordings r where r.interaction_id = i.id order by r.started_at desc limit 1) as recording_ms,
       (select ce.decision from consent_events ce where ce.interaction_id = i.id order by ce.at desc limit 1) as consent,
       (select s.total from scores s where s.interaction_id = i.id order by s.created_at desc limit 1) as score
from interactions i
join members m on m.id = i.member_id
left join customers c on c.id = i.customer_id;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.tenants             enable row level security;
alter table public.business_units      enable row level security;
alter table public.teams               enable row level security;
alter table public.members             enable row level security;
alter table public.process_templates   enable row level security;
alter table public.process_versions    enable row level security;
alter table public.customers           enable row level security;
alter table public.interactions        enable row level security;
alter table public.consent_events      enable row level security;
alter table public.recordings          enable row level security;
alter table public.audio_chunks        enable row level security;
alter table public.transcript_segments enable row level security;
alter table public.step_events         enable row level security;
alter table public.checklist_results   enable row level security;
alter table public.coach_events        enable row level security;
alter table public.priorities          enable row level security;
alter table public.options             enable row level security;
alter table public.scores              enable row level security;
alter table public.insights            enable row level security;
alter table public.notes               enable row level security;
alter table public.integration_syncs   enable row level security;
alter table public.model_runs          enable row level security;
alter table public.events              enable row level security;

-- company structure: everyone in the company reads; admins (and leaders for their pod's people) write
create policy read_own_tenant on public.tenants for select to authenticated using (id = private.my_tenant());
create policy admin_update on public.tenants for update to authenticated using (id = private.my_tenant() and private.my_role() = 'admin');

create policy read on public.business_units for select to authenticated using (tenant_id = private.my_tenant());
create policy write on public.business_units for all to authenticated
  using (tenant_id = private.my_tenant() and private.my_role() in ('admin','manager'))
  with check (tenant_id = private.my_tenant() and private.my_role() in ('admin','manager'));

create policy read on public.teams for select to authenticated using (tenant_id = private.my_tenant());
create policy write on public.teams for all to authenticated
  using (tenant_id = private.my_tenant() and private.my_role() in ('admin','manager'))
  with check (tenant_id = private.my_tenant() and private.my_role() in ('admin','manager'));

create policy read on public.members for select to authenticated using (tenant_id = private.my_tenant());
create policy admin_write on public.members for all to authenticated
  using (tenant_id = private.my_tenant() and private.my_role() in ('admin','manager'))
  with check (tenant_id = private.my_tenant() and private.my_role() in ('admin','manager'));
-- a pod leader adds and edits the field people of their own pod
create policy lead_write on public.members for all to authenticated
  using (tenant_id = private.my_tenant() and private.my_role() = 'lead' and team_id = private.my_team() and role in ('tech','sales','csr','agent'))
  with check (tenant_id = private.my_tenant() and private.my_role() = 'lead' and team_id = private.my_team() and role in ('tech','sales','csr','agent'));

-- processes: everyone reads (phones need them); leaders, managers, admins write
create policy read on public.process_templates for select to authenticated using (tenant_id = private.my_tenant());
create policy write on public.process_templates for all to authenticated
  using (tenant_id = private.my_tenant() and private.is_leader()) with check (tenant_id = private.my_tenant() and private.is_leader());
create policy read on public.process_versions for select to authenticated using (tenant_id = private.my_tenant());
create policy write on public.process_versions for all to authenticated
  using (tenant_id = private.my_tenant() and private.is_leader()) with check (tenant_id = private.my_tenant() and private.is_leader());

create policy read on public.customers for select to authenticated using (tenant_id = private.my_tenant());
create policy write on public.customers for insert to authenticated with check (tenant_id = private.my_tenant());
create policy upd on public.customers for update to authenticated using (tenant_id = private.my_tenant());

-- interactions: the employee who ran it, their pod leader, and company-wide roles
create policy read on public.interactions for select to authenticated using (private.can_see(tenant_id, member_id, team_id));
create policy ins on public.interactions for insert to authenticated with check (tenant_id = private.my_tenant() and member_id = private.my_member());
create policy upd on public.interactions for update to authenticated
  using (member_id = private.my_member() or (private.is_leader() and private.can_see(tenant_id, member_id, team_id)));

-- children of an interaction: read if you can see the interaction; the employee writes their own,
-- leaders write coaching-type rows (coach events, scores, notes, insights, priorities)
do $$
declare t text;
begin
  foreach t in array array['consent_events','recordings','transcript_segments','step_events','checklist_results',
                           'coach_events','priorities','options','scores','insights','notes','integration_syncs']
  loop
    execute format('create policy read on public.%I for select to authenticated using (private.can_see_interaction(interaction_id))', t);
    execute format('create policy own_insert on public.%I for insert to authenticated with check (private.owns_interaction(interaction_id))', t);
  end loop;
  foreach t in array array['checklist_results','options','recordings','transcript_segments','priorities']
  loop
    execute format('create policy own_update on public.%I for update to authenticated using (private.owns_interaction(interaction_id))', t);
  end loop;
  foreach t in array array['coach_events','scores','notes','insights','priorities']
  loop
    execute format('create policy leader_insert on public.%I for insert to authenticated with check (private.is_leader() and private.can_see_interaction(interaction_id))', t);
    execute format('create policy leader_update on public.%I for update to authenticated using (private.is_leader() and private.can_see_interaction(interaction_id))', t);
  end loop;
end $$;
-- consent rows are never changed or deleted by anyone signed in (no update/delete policy)

create policy read on public.audio_chunks for select to authenticated
  using (exists (select 1 from public.recordings r where r.id = recording_id and private.can_see_interaction(r.interaction_id)));
create policy read on public.model_runs for select to authenticated
  using (interaction_id is null and tenant_id = private.my_tenant() or private.can_see_interaction(interaction_id));
create policy read on public.events for select to authenticated
  using (tenant_id = private.my_tenant() and private.is_leader() and (interaction_id is null or private.can_see_interaction(interaction_id)));

alter table public.recording_secrets enable row level security;   -- no policies: server only
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Supabase-only parts (skipped when testing on plain Postgres)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'auth') and to_regclass('auth.users') is not null then
    execute 'create trigger link_member after insert on auth.users for each row execute function private.link_member()';
    execute 'create trigger link_member_email after update of email on auth.users for each row execute function private.link_member()';
  end if;

  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('recordings', 'recordings', false, 52428800),
           ('media', 'media', false, 26214400)
    on conflict (id) do nothing;
    -- paths: <tenant_id>/<interaction_id>/...  Only the server writes recordings; people who can see
    -- the interaction may read them (the console plays them through signed URLs).
    execute $p$create policy "read recordings of visible interactions" on storage.objects for select to authenticated
      using (bucket_id in ('recordings','media') and (storage.foldername(name))[1] = private.my_tenant()::text
             and private.can_see_interaction(((storage.foldername(name))[2])::uuid))$p$;
    execute $p$create policy "employee uploads photos" on storage.objects for insert to authenticated
      with check (bucket_id = 'media' and (storage.foldername(name))[1] = private.my_tenant()::text
             and private.owns_interaction(((storage.foldername(name))[2])::uuid))$p$;
  end if;

  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.interactions, public.transcript_segments,
      public.coach_events, public.step_events, public.recordings, public.events;
  end if;
end $$;
