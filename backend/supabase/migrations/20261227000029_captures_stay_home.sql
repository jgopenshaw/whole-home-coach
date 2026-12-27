-- 0.44.0 (field captures): the homeowner's words the rep keeps never go to the learning store.
-- Typed and kept answers are saved as checklist results. Until now learning.export_interaction copied every one of them,
-- with names removed. From here on it leaves out:
--   - every free-text answer on a step of The Expert in the Room (reasons, pains, rooms, people, what
--     they want, priorities, the agreed plan, …), also in a company's own copy of that template, whose steps keep their ids
--   - the lead source, which can name a partner company
--   - a free-text answer on any other template whose label says it holds their words
-- Readings, checks, picks, ticks and other notes are copied as before. The visit itself keeps everything.
-- Safe to run twice.

create or replace function learning.is_their_words(p_step text, p_item text, p_label text, p_kind text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select coalesce(p_item = 'e_lead_source', false)
      or (coalesce(p_kind, 'text') in ('text', 'longtext')
          and (coalesce(p_step, '') like 'x\_%' or coalesce(p_item, '') like 'e\_%'
               or coalesce(p_label, '') ~* '\m(their|own|customer.s|homeowner.s) (own )?(most vivid )?words\M'))
$$;

-- as in 20261209000003_background_voices.sql, with that one line added to the checklist copy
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
    from public.checklist_results where interaction_id = i.id
     and not learning.is_their_words(step_id, item_id, label, kind);   -- the homeowner's words stay with the company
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

-- copies made before this update: the same answers are taken out of the learning store (the visits keep them)
delete from learning.checklist where learning.is_their_words(step_id, item_id, label, kind);
