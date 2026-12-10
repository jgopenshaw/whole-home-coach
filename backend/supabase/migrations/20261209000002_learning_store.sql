-- =====================================================================
-- Whole-Home Coach: de-identified learning store (data for AI training)
-- ---------------------------------------------------------------------
-- Rule: no customer data ever reaches AI training.
--
--   Company silo (public schema, Row Level Security)      Learning store (schema "learning")
--   ---------------------------------------------         ----------------------------------
--   customers: name, address, phone, email, ST id   --X   never copied
--   recordings: raw audio                            --X   never copied (deleted after retention)
--   transcript_segments (raw text)                   -->   learning.transcript: REDACTED text
--   checklist, steps, options, scores, coach ...     -->   same facts, free text redacted
--   interactions: dates, place                       -->   month only, ZIP3 region only
--   ids                                              -->   random pseudonyms (per-company salt)
--
-- The learning schema is not exposed through the API and has no policies: the apps cannot read
-- or write it. Only the AI service (service role) reads it. Rows are written automatically when
-- a visit is completed and again when its full transcript is ready, only for companies whose
-- master agreement allows it (tenants.ai_tenant_coach for their own coach, tenants.ai_shared_learning
-- for the shared model; learning.interactions.shared_ok marks the second).
--
-- Redaction is rule-based (patterns plus the names we know: customer, people present, staff,
-- company). It removes most identifiers but not every possible one (for example an unusual
-- name said in passing), so every export is scored for review and a sample is flagged for a human
-- spot check (learning.review_queue). Add a name-detection model before training at scale.
-- =====================================================================

-- ---------- customer identity stays in customers; visits point to it by id only ----------
alter table public.interactions add column if not exists customer_ref text;   -- ServiceTitan customer/job ref from the phone
create or replace function private.fill_interaction() returns trigger
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  if auth.uid() is not null then
    me := private.me();
    if me.id is null then raise exception 'not a member of any company'; end if;
    if tg_op = 'INSERT' then
      new.tenant_id := me.tenant_id;
      new.member_id := me.id;
      new.team_id   := coalesce(new.team_id, me.team_id);
    else
      new.tenant_id := old.tenant_id; new.member_id := old.member_id; new.client_ref := old.client_ref;
    end if;
  end if;
  if new.customer_id is null and new.customer_ref is not null then
    select id into new.customer_id from public.customers where tenant_id = new.tenant_id and external_ref = new.customer_ref;
  end if;
  return new;
end $$;

-- per-company secret for pseudonyms (not readable by anyone signed in)
create table if not exists private.tenant_secrets (
  tenant_id     uuid primary key references public.tenants(id) on delete cascade,
  learning_salt text not null default encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex')
);

create schema if not exists learning;
revoke all on schema learning from public, anon, authenticated;
grant usage on schema learning to service_role;

create table learning.interactions (
  learning_id       text primary key,          -- pseudonym of the interaction
  tenant_ref        text not null,             -- pseudonym of the company (keeps each company's coach separate)
  shared_ok         boolean not null,          -- company allows the shared model to learn from it
  track             text not null,
  kind              text,
  month             date,                      -- first day of the month only
  region            text,                      -- ZIP3 (first three digits) or state
  state             text,
  process_name      text,
  process_version   integer,
  outcome           text,
  sold_amount       numeric(12,2),
  duration_s        integer,
  employee_ref      text,                      -- pseudonym of the employee (for per-person patterns, never a name)
  employee_role     text,
  consent           text,                      -- granted / declined / revoked / none
  transcript_source text,
  redaction_version text not null,
  review_score      real,                      -- 0 = clean, higher = more likely something slipped through
  needs_review      boolean not null default false,
  review_reasons    text[] not null default '{}',
  reviewed_at       timestamptz,
  reviewed_ok       boolean,
  exported_at       timestamptz not null default now()
);
create table learning.transcript (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  seq int not null, start_ms int, end_ms int, speaker text, text text not null, tone text,
  primary key (learning_id, seq)
);
create table learning.steps (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  seq int not null, step_id text, step_title text, event text, actor text, offset_s int, detail jsonb,
  primary key (learning_id, seq)
);
create table learning.checklist (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  step_id text, item_id text, label text, kind text, value jsonb, passed boolean, unit text, required boolean,
  primary key (learning_id, step_id, item_id)
);
create table learning.options (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  position smallint, title text, price numeric(12,2), items jsonb, chosen boolean,
  primary key (learning_id, position)
);
create table learning.scores (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  scorecard text, scored_by text, total real, max real, tier text, items jsonb,
  primary key (learning_id, scorecard, scored_by)
);
create table learning.coach (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  seq int not null, kind text, actor text, text text, offset_s int,
  primary key (learning_id, seq)
);
create table learning.priorities (
  learning_id text not null references learning.interactions(learning_id) on delete cascade,
  topic text, weight real, rank smallint,
  primary key (learning_id, topic)
);
do $$ declare t text; begin
  foreach t in array array['interactions','transcript','steps','checklist','options','scores','coach','priorities'] loop
    execute format('alter table learning.%I enable row level security', t);        -- no policies: closed to the apps
    execute format('grant select, insert, update, delete on learning.%I to service_role', t);
  end loop;
end $$;

create or replace view learning.review_queue as
  select learning_id, track, month, review_score, review_reasons, exported_at
  from learning.interactions where needs_review and reviewed_at is null order by review_score desc;
grant select on learning.review_queue to service_role;

-- ---------- redaction ----------
create or replace function learning.re_escape(t text) returns text language sql immutable as $$
  select regexp_replace(t, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') $$;

-- names: [{"n": "Karen", "tag": "[NAME]"}, ...]  (tokens of 3+ letters)
create or replace function learning.redact(p_text text, p_names jsonb default '[]') returns text
language plpgsql immutable as $$
declare t text := coalesce(p_text, ''); r jsonb;
begin
  -- contact details and numbers that identify a person
  t := regexp_replace(t, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[EMAIL]', 'g');
  t := regexp_replace(t, '\m\d{3}-\d{2}-\d{4}\M', '[SSN]', 'g');
  t := regexp_replace(t, '\m(\d[ -]?){12,18}\d\M', '[CARD]', 'g');
  t := regexp_replace(t, '(\+?1[ .-]?)?\(?\m\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\M', '[PHONE]', 'g');
  -- street addresses: number + up to 4 words + street type
  t := regexp_replace(t, '\m\d{1,6}\s+([NSEW]\.?\s+)?([A-Za-z0-9''.]+\s+){0,4}(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|court|ct|way|place|pl|circle|cir|parkway|pkwy|highway|hwy|trail|trl|terrace|ter|loop)\M\.?', '[ADDRESS]', 'gi');
  t := regexp_replace(t, '\m(apt|apartment|suite)\.?\s*#?\s*[A-Za-z0-9-]+', '[UNIT]', 'gi');
  t := regexp_replace(t, '\munit\s*#\s*[A-Za-z0-9-]+', '[UNIT]', 'gi');
  t := regexp_replace(t, '(zip( code)?\s*(is|:)?\s*)\d{5}(-\d{4})?', '\1[ZIP]', 'gi');
  t := regexp_replace(t, '\m(account|acct|member|policy|customer|job|invoice)\s*(number|no\.?|#)?\s*(is|:)?\s*[A-Z0-9-]{5,}\M', '\1 [ID]', 'gi');
  -- the names we know (customer, everyone who agreed to recording, staff, company)
  for r in select * from jsonb_array_elements(coalesce(p_names, '[]'::jsonb)) loop
    if length(r->>'n') >= 3 then
      t := regexp_replace(t, '\m' || learning.re_escape(r->>'n') || '(''s)?\M', (r->>'tag') || '\1', 'gi');
    end if;
  end loop;
  -- names introduced in speech: "my name is Dana", "Mrs. Ortiz", "this is Sam"
  t := regexp_replace(t, '((my|his|her|our|their) (name is|name''s|wife|husband|son|daughter|neighbor|tenant|landlord) )[A-Z][a-z]+', '\1[NAME]', 'g');
  t := regexp_replace(t, '\m(Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z][a-z]+', '\1. [NAME]', 'g');
  t := regexp_replace(t, '\m((I''m|I am|this is|it''s) )[A-Z][a-z]+(?= (from|with|here|calling))', '\1[NAME]', 'g');
  return t;
end $$;

-- how likely is it that something personal slipped through? (0 = nothing suspicious)
create or replace function learning.residual_risk(p_text text) returns real language sql immutable as $$
  select (case when p_text ~ '\d{5,}' then 1 else 0 end
        + case when p_text ~ '@' then 1 else 0 end
        + case when p_text ~* '\m(name is|call me|my (wife|husband|son|daughter))\M\s+(?!\[)' then 1 else 0 end
        + case when p_text ~ '\m(street|avenue|road|drive|lane|court)\M' and p_text ~ '\m\d{2,}\M' then 0.5 else 0 end)::real
$$;

-- jsonb values: redact every string inside
create or replace function learning.redact_json(v jsonb, p_names jsonb) returns jsonb language plpgsql immutable as $$
declare k text; out jsonb; e jsonb;
begin
  if v is null then return null; end if;
  case jsonb_typeof(v)
    when 'string' then return to_jsonb(learning.redact(v #>> '{}', p_names));
    when 'array'  then out := '[]'; for e in select * from jsonb_array_elements(v) loop out := out || jsonb_build_array(learning.redact_json(e, p_names)); end loop; return out;
    when 'object' then out := '{}'; for k, e in select * from jsonb_each(v) loop
                         if k in ('name','note','text','v') or jsonb_typeof(e) in ('string','array','object') then out := out || jsonb_build_object(k, learning.redact_json(e, p_names));
                         else out := out || jsonb_build_object(k, e); end if; end loop; return out;
    else return v;
  end case;
end $$;

-- ---------- export one interaction ----------
create or replace function learning.export_interaction(p_id uuid) returns text
language plpgsql security definer set search_path = public, learning, private as $$
declare
  i public.interactions; tn public.tenants; c public.customers; salt text; lid text; names jsonb := '[]';
  cons text; revoked_ms int; src text; risk real := 0; reasons text[] := '{}'; dur int; zip3 text;
  ver constant text := 'redact-v1';
begin
  select * into i from public.interactions where id = p_id;
  if i.id is null then return null; end if;
  select * into tn from public.tenants where id = i.tenant_id;
  if not (tn.ai_tenant_coach or tn.ai_shared_learning) then return null; end if;   -- company has not allowed AI learning
  insert into private.tenant_secrets (tenant_id) values (i.tenant_id) on conflict do nothing;
  select learning_salt into salt from private.tenant_secrets where tenant_id = i.tenant_id;
  lid := encode(sha256(convert_to(salt || ':i:' || i.id::text, 'UTF8')), 'hex');
  select * into c from public.customers where id = i.customer_id;

  -- names to remove: customer, people who agreed to recording, the company's staff, the company itself, job card names
  names := coalesce((select jsonb_agg(jsonb_build_object('n', w, 'tag', '[NAME]'))
             from (select distinct regexp_split_to_table(coalesce(c.name,'') || ' ' || coalesce(i.field_data->'job'->>'people','') || ' ' || coalesce(i.field_data->'job'->>'home','') || ' ' ||
                    coalesce((select string_agg(array_to_string(parties, ' '), ' ') from public.consent_events where interaction_id = i.id), ''), '[^A-Za-z''-]+') w) x
             where length(w) >= 3 and lower(w) not in ('and','the','residence','family','home','house','example','mrs','miss')), '[]')
        || coalesce((select jsonb_agg(jsonb_build_object('n', w, 'tag', '[EMPLOYEE]'))
             from (select distinct regexp_split_to_table(full_name, '[^A-Za-z''-]+') w from public.members where tenant_id = i.tenant_id) x where length(w) >= 3), '[]')
        || jsonb_build_array(jsonb_build_object('n', tn.name, 'tag', '[COMPANY]'));

  select decision into cons from public.consent_events where interaction_id = i.id order by at desc limit 1;
  select min(offset_ms) into revoked_ms from public.consent_events where interaction_id = i.id and decision = 'revoked';
  zip3 := nullif(left(regexp_replace(coalesce(c.postal_code, ''), '\D', '', 'g'), 3), '');
  select max(duration_ms) / 1000 into dur from public.recordings where interaction_id = i.id;

  delete from learning.interactions where learning_id = lid;   -- re-export replaces everything
  insert into learning.interactions (learning_id, tenant_ref, shared_ok, track, kind, month, region, state, process_name, process_version,
      outcome, sold_amount, duration_s, employee_ref, employee_role, consent, redaction_version)
  values (lid, encode(sha256(convert_to(salt || ':t', 'UTF8')), 'hex'), tn.ai_shared_learning, i.track, i.kind,
      date_trunc('month', coalesce(i.started_at, i.created_at))::date, coalesce(zip3, coalesce(c.state, i.location_state)), coalesce(c.state, i.location_state),
      i.process_snapshot->>'name', nullif(i.process_snapshot->>'version','')::int,
      learning.redact(i.outcome, names), i.sold_amount, dur,
      encode(sha256(convert_to(salt || ':m:' || i.member_id::text, 'UTF8')), 'hex'), (select role from public.members where id = i.member_id),
      coalesce(cons, 'none'), ver);

  -- transcript: only with recording consent, only up to a revocation, best source available
  if cons is not null and exists (select 1 from public.consent_events where interaction_id = i.id and decision = 'granted') then
    select s.source into src from public.transcript_segments s where s.interaction_id = i.id
     order by case s.source when 'server_final' then 0 when 'manual' then 1 when 'server_live' then 2 else 3 end limit 1;
    insert into learning.transcript (learning_id, seq, start_ms, end_ms, speaker, text, tone)
    select lid, row_number() over (order by s.start_ms, s.id), s.start_ms, s.end_ms, s.speaker, learning.redact(s.text, names), s.tone
      from public.transcript_segments s
     where s.interaction_id = i.id and s.source = src and (revoked_ms is null or s.start_ms < revoked_ms);
    update learning.interactions set transcript_source = src where learning_id = lid;
  end if;

  insert into learning.steps (learning_id, seq, step_id, step_title, event, actor, offset_s, detail)
  select lid, row_number() over (order by at, id), step_id, step_title, event, actor,
         extract(epoch from at - coalesce(i.started_at, i.created_at))::int, learning.redact_json(detail, names)
    from public.step_events where interaction_id = i.id;
  insert into learning.checklist (learning_id, step_id, item_id, label, kind, value, passed, unit, required)
  select lid, step_id, item_id, label, kind,
         case when kind = 'photo' then to_jsonb(coalesce(jsonb_array_length(case when jsonb_typeof(value) = 'array' then value else '[]' end), 0)) else learning.redact_json(value, names) end,
         passed, unit, required
    from public.checklist_results where interaction_id = i.id;
  insert into learning.options (learning_id, position, title, price, items, chosen)
  select lid, position, learning.redact(title, names), price, learning.redact_json(items, names), chosen from public.options where interaction_id = i.id;
  insert into learning.scores (learning_id, scorecard, scored_by, total, max, tier, items)
  select lid, scorecard, scored_by, total, max, tier, learning.redact_json(items, names) from public.scores where interaction_id = i.id;
  insert into learning.coach (learning_id, seq, kind, actor, text, offset_s)
  select lid, row_number() over (order by at, id), kind, actor, learning.redact(text, names),
         extract(epoch from at - coalesce(i.started_at, i.created_at))::int
    from public.coach_events where interaction_id = i.id;
  insert into learning.priorities (learning_id, topic, weight, rank)
  select lid, topic, max(weight), min(rank) from public.priorities where interaction_id = i.id group by topic;

  -- review flags: anything suspicious left, or a random 5% sample for a human spot check
  select coalesce(sum(learning.residual_risk(text)), 0) into risk from learning.transcript where learning_id = lid;
  if risk > 0 then reasons := reasons || 'possible identifier left in transcript'::text; end if;
  if random() < 0.05 then reasons := reasons || 'random spot check'::text; end if;
  update learning.interactions set review_score = risk, needs_review = cardinality(reasons) > 0, review_reasons = reasons where learning_id = lid;

  perform private.emit(i.tenant_id, 'learning.exported', 'learning.interactions', lid, i.id, jsonb_build_object('needs_review', cardinality(reasons) > 0));
  return lid;
end $$;
revoke all on function learning.export_interaction(uuid) from public;
grant execute on function learning.export_interaction(uuid) to service_role;

-- export automatically: when a visit is completed, and again when its full transcript is ready.
-- A failure here never blocks the apps (it is logged as an event instead).
create or replace function private.auto_export() returns trigger
language plpgsql security definer set search_path = public as $$
declare iid uuid := case when tg_table_name = 'interactions' then new.id else (to_jsonb(new)->>'interaction_id')::uuid end;
begin
  if (tg_table_name = 'interactions' and new.status = 'completed' and old.status is distinct from 'completed')
     or (tg_table_name = 'recordings' and new.status = 'transcribed' and old.status is distinct from 'transcribed') then
    begin
      perform learning.export_interaction(iid);
    exception when others then
      perform private.emit(new.tenant_id, 'learning.export_failed', tg_table_name, iid::text, iid, jsonb_build_object('error', sqlerrm));
    end;
  end if;
  return null;
end $$;
create trigger learning_export after update on public.interactions for each row execute function private.auto_export();
create trigger learning_export after update on public.recordings for each row execute function private.auto_export();

-- When a company switches AI learning off, or a customer asks to be forgotten, remove their exports.
create or replace function learning.forget_interaction(p_id uuid) returns void language plpgsql security definer set search_path = public, learning, private as $$
declare salt text; t uuid;
begin
  select tenant_id into t from public.interactions where id = p_id;
  select learning_salt into salt from private.tenant_secrets where tenant_id = t;
  if salt is not null then delete from learning.interactions where learning_id = encode(sha256(convert_to(salt || ':i:' || p_id::text, 'UTF8')), 'hex'); end if;
end $$;
revoke all on function learning.forget_interaction(uuid) from public;
grant execute on function learning.forget_interaction(uuid) to service_role;

-- ---------- raw audio retention ----------
-- Recordings older than the company's retention period. The recording function's "purge" action
-- deletes their files and marks them deleted; schedule it daily (see backend/README.md).
create or replace function private.expired_recordings() returns table (recording_id uuid, tenant_id uuid, interaction_id uuid)
language sql stable security definer set search_path = public as $$
  select r.id, r.tenant_id, r.interaction_id from public.recordings r join public.tenants t on t.id = r.tenant_id
   where r.status <> 'deleted' and r.started_at < now() - make_interval(days => t.retention_days_audio)
$$;
create or replace function public.expired_recordings() returns table (recording_id uuid, tenant_id uuid, interaction_id uuid)
language sql stable security definer set search_path = public as $$ select * from private.expired_recordings() $$;
revoke all on function public.expired_recordings() from public, anon, authenticated;
grant execute on function public.expired_recordings() to service_role;

-- the console's list shows the customer from the customers table
create or replace view public.interaction_list with (security_invoker = true) as
select i.id, i.tenant_id, i.team_id, i.member_id, m.full_name as employee, i.track, i.kind, i.status, i.started_at, i.ended_at,
       i.outcome, i.sold_amount, i.external_job_id, i.location_state,
       coalesce(c.name, i.field_data->'job'->>'label') as customer,
       (select r.status from recordings r where r.interaction_id = i.id order by r.started_at desc limit 1) as recording_status,
       (select r.duration_ms from recordings r where r.interaction_id = i.id order by r.started_at desc limit 1) as recording_ms,
       (select ce.decision from consent_events ce where ce.interaction_id = i.id order by ce.at desc limit 1) as consent,
       (select s.total from scores s where s.interaction_id = i.id order by s.created_at desc limit 1) as score
from interactions i
join members m on m.id = i.member_id
left join customers c on c.id = i.customer_id;
