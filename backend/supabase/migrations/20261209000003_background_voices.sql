-- Whole-Home Coach 0003: background voices (TV, radio, music, other people in the house)
-- ---------------------------------------------------------------------
-- Raw audio is kept as recorded. What changes is how the transcript is labelled:
--   transcript_segments.relevance  conversation | background | off_topic
--     background = a speaker the filter judged not part of the visit (far from the phone, not talking with the tech)
--     off_topic  = a line the AI cleanup pass judged not part of the visit (TV ad, lyrics, other room)
--   relevance_by  speaker_filter | ai | leader  (who decided; a leader can override in the console)
--   level_db      loudness of the line on the phone, dBFS (closer to 0 = louder = closer to the phone)
-- AI coaching, scoring and training use only relevance = 'conversation'. The learning export
-- below leaves the rest out. audio_chunks.levels holds the phone's loudness record (one byte per
-- 100 ms, dB below full scale); recordings.audio_quality holds the per-speaker numbers.

alter table public.audio_chunks add column if not exists levels bytea;
alter table public.recordings   add column if not exists audio_quality jsonb;
alter table public.transcript_segments
  add column if not exists relevance text not null default 'conversation',
  add column if not exists relevance_by text,
  add column if not exists level_db real;
alter table public.transcript_segments
  add constraint transcript_segments_relevance_check check (relevance in ('conversation','background','off_topic')),
  add constraint transcript_segments_relevance_by_check check (relevance_by in ('speaker_filter','ai','leader'));

-- chunk intake with the loudness record
drop function if exists public.register_chunk(uuid,int,text,int,text,int,int);
create or replace function public.register_chunk(p_recording uuid, p_seq int, p_path text, p_bytes int, p_sha text,
                                                 p_start_ms int, p_duration_ms int, p_levels bytea default null)
returns public.recordings language plpgsql security definer set search_path = public as $$
declare r public.recordings;
begin
  insert into public.audio_chunks (recording_id, seq, tenant_id, storage_path, bytes, sha256, start_ms, duration_ms, levels)
  select p_recording, p_seq, tenant_id, p_path, p_bytes, p_sha, p_start_ms, p_duration_ms, p_levels from public.recordings where id = p_recording
  on conflict (recording_id, seq) do update set storage_path = excluded.storage_path, bytes = excluded.bytes,
      sha256 = excluded.sha256, levels = coalesce(excluded.levels, public.audio_chunks.levels), received_at = now();
  update public.recordings rr set
      chunks_received = (select count(*) from public.audio_chunks c where c.recording_id = p_recording),
      bytes_received  = (select coalesce(sum(bytes),0) from public.audio_chunks c where c.recording_id = p_recording)
   where rr.id = p_recording returning * into r;
  return r;
end $$;
revoke all on function public.register_chunk(uuid,int,text,int,text,int,int,bytea) from public, anon, authenticated;

-- a pod leader (or the employee on their own visit) corrects a line: part of the visit or not
create or replace function public.set_segment_relevance(p_id bigint, p_relevance text)
returns void language plpgsql security definer set search_path = public as $$
declare iid uuid;
begin
  if p_relevance not in ('conversation','background','off_topic') then raise exception 'bad relevance'; end if;
  select interaction_id into iid from public.transcript_segments where id = p_id;
  if iid is null then raise exception 'not found'; end if;
  if not ((private.is_leader() and private.can_see_interaction(iid)) or private.owns_interaction(iid)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.transcript_segments set relevance = p_relevance, relevance_by = 'leader' where id = p_id;
end $$;
revoke all on function public.set_segment_relevance(bigint, text) from public, anon;
grant execute on function public.set_segment_relevance(bigint, text) to authenticated;

-- bundle: every line, with its relevance (consumers filter on relevance = 'conversation')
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
                        'text', s.text, 'confidence', s.confidence, 'tone', s.tone, 'source', s.source,
                        'id', s.id, 'relevance', s.relevance, 'relevance_by', s.relevance_by, 'level_db', s.level_db) order by s.start_ms)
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

-- learning export: conversation lines only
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
     where s.interaction_id = i.id and s.source = src and (revoked_ms is null or s.start_ms < revoked_ms)
       and s.relevance = 'conversation';          -- TV, radio, other rooms: never in training data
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
