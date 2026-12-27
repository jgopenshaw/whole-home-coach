-- 0.46.0 (questions the AI wrote): when a rep asks one in Discovery, a clean copy is kept for the company to review.
-- The phone takes the homeowner's words, the person and the room out (js/questions-written.js); the rescore function
-- checks each copy again against the whole conversation and saves it here. Company data only: never in learning.*, never
-- sent to an AI, and deleted with the visit.
-- 1. engine_questions: one row per question and visit. Only the server writes; people go through the functions below.
-- 2. engine_question_choices: what a manager decided ("added" or "dismissed"), so a question comes up once.
-- 3. review_engine_questions(), add_engine_question(), dismiss_engine_question(): managers and admins, own company.
-- 4. set_question_library() keeps a question's place in The Expert in the Room (set, source, added_at).
-- Safe to run twice.

create table if not exists public.engine_questions (
  id              bigint generated always as identity primary key,
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  interaction_id  uuid not null references public.interactions(id) on delete cascade,
  text            text not null check (char_length(text) between 1 and 160),
  stage           text not null check (stage in ('ladder', 'outcome')),
  rung            text check (rung in ('facts', 'effect', 'future', 'fix')),
  topic           text not null check (topic in ('general', 'any', 'comfort', 'dust', 'bills', 'noise')),
  opened          boolean not null default false,   -- the answer had something in it: a vivid word, a person, a worry...
  key             text generated always as (md5(stage || '|' || coalesce(rung, '') || '|' || lower(text))) stored,
  created_at      timestamptz not null default now(),
  check ((stage = 'ladder') = (rung is not null)),
  unique (interaction_id, key)
);
create index if not exists engine_questions_tenant on public.engine_questions (tenant_id, key);
alter table public.engine_questions enable row level security;
revoke all on public.engine_questions from anon, authenticated;

create table if not exists public.engine_question_choices (
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  key         text not null check (key ~ '^[0-9a-f]{32}$'),
  choice      text not null check (choice in ('added', 'dismissed')),
  chosen_by   uuid references public.members(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (tenant_id, key)
);
alter table public.engine_question_choices enable row level security;
revoke all on public.engine_question_choices from anon, authenticated;
-- no policies on either table

-- the rescore function saves a visit's clean copies: each run replaces that visit's earlier ones.
-- Nothing is kept without the homeowner's consent, or for a company that does not use outside AI.
create or replace function public.save_engine_questions(p_id uuid, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare t uuid; n integer := 0;
begin
  select i.tenant_id into t from interactions i join tenants x on x.id = i.tenant_id
   where i.id = p_id and x.outside_ai
     and (select ce.decision from consent_events ce where ce.interaction_id = i.id order by ce.at desc limit 1) = 'granted';
  delete from engine_questions where interaction_id = p_id;
  if t is null then return 0; end if;
  insert into engine_questions (tenant_id, interaction_id, text, stage, rung, topic, opened)
    select t, p_id, btrim(r->>'text'), r->>'stage', r->>'rung', r->>'topic', coalesce((r->>'opened')::boolean, false)
      from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
    on conflict (interaction_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.save_engine_questions(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_engine_questions(uuid, jsonb) to service_role;

-- the review list: never which rep or which visit
create or replace function public.review_engine_questions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'outside_ai', (select outside_ai from tenants where id = private.my_tenant()),
    'questions', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.opened desc, g.visits desc, g.text)
        from (select q.key, min(q.text) as text, min(q.stage) as stage, min(q.rung) as rung, min(q.topic) as topic,
                     count(*) as visits, count(*) filter (where q.opened) as opened
                from engine_questions q
               where q.tenant_id = private.my_tenant()
                 and not exists (select 1 from engine_question_choices c where c.tenant_id = q.tenant_id and c.key = q.key)
               group by q.key
               order by count(*) filter (where q.opened) desc, count(*) desc
               limit 50) g), '[]'::jsonb));
end $$;
revoke all on function public.review_engine_questions() from public, anon;
grant execute on function public.review_engine_questions() to authenticated;

-- "Not this one": off the list for good
create or replace function public.dismiss_engine_question(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  if not exists (select 1 from engine_questions where tenant_id = private.my_tenant() and key = p_key) then
    raise exception 'that question is no longer on the list' using errcode = '22023';
  end if;
  insert into engine_question_choices (tenant_id, key, choice, chosen_by)
    values (private.my_tenant(), p_key, 'dismissed', private.my_member()) on conflict (tenant_id, key) do nothing;
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.engine_question_dismissed', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'key', p_key));
end $$;
revoke all on function public.dismiss_engine_question(text) from public, anon;
grant execute on function public.dismiss_engine_question(text) to authenticated;

-- as in 20261227000028_fix_rung.sql, keeping set, source and added_at on questions for The Expert in the Room
create or replace function public.set_question_library(p_lib jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h jsonb := coalesce(p_lib->'hidden', '[]'::jsonb);
        a jsonb := coalesce(p_lib->'added', '[]'::jsonb);
        x jsonb;
        out jsonb;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  if jsonb_typeof(h) <> 'array' or jsonb_typeof(a) <> 'array' then raise exception 'hidden and added must be lists' using errcode = '22023'; end if;
  if jsonb_array_length(h) > 500 then raise exception 'at most 500 hidden questions' using errcode = '22023'; end if;
  if jsonb_array_length(a) > 200 then raise exception 'at most 200 company questions' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(h) loop
    if jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 60 then raise exception 'a hidden id is not valid' using errcode = '22023'; end if;
  end loop;
  for x in select * from jsonb_array_elements(a) loop
    if jsonb_typeof(x) <> 'object'
       or char_length(btrim(coalesce(x->>'text', ''))) not between 1 and 160
       or coalesce(x->>'id', '') !~ '^co\.[a-z0-9-]{1,40}$'
       or coalesce(x->>'stage', '') not in ('frame','situation','ladder','uncover','outcome','qualify','summary','inspect','reframe','present','commit','turnover','objection','followup')
       or coalesce(x->>'topic', '') not in ('general','any','system','comfort','dust','bills','household','repairs','noise','think','price','quotes','spouse','timing','skeptic','wait')
       or coalesce(x->>'track', '') not in ('sales','tech','both')
       or (x->>'rung' is not null and x->>'rung' not in ('facts','effect','future','fix','tie'))
       -- for The Expert in the Room: a Discovery ladder or outcome question
       or (x->>'set' is not null and (x->>'set' <> 'discovery' or x->>'track' <> 'sales' or x->>'stage' not in ('ladder','outcome')
            or (x->>'stage' = 'ladder') <> (x->>'rung' is not null) or coalesce(x->>'added_at', '') !~ '^\d{4}-\d{2}-\d{2}T[0-9:.+Z-]{5,30}$')) then
      raise exception 'a company question is not valid: %', left(coalesce(x->>'text', ''), 80) using errcode = '22023';
    end if;
  end loop;
  if p_lib ? 'learn' and jsonb_typeof(p_lib->'learn') <> 'boolean' then raise exception 'learn must be true or false' using errcode = '22023'; end if;
  out := jsonb_build_object('hidden', h, 'learn', coalesce((p_lib->>'learn')::boolean, true),
    'added', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'stage', e->>'stage', 'topic', e->>'topic', 'rung', case when e->>'rung' = 'tie' then to_jsonb('fix'::text) else e->'rung' end, 'track', e->>'track',
                        'text', btrim(e->>'text'), 'fit', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(coalesce(e->'fit', '[]')) f
                                                                     where f in ('driver','socializer','relater','analytical','ready','disengaged')), '[]'::jsonb))
                        || case when e->>'set' is null then '{}'::jsonb
                                else jsonb_build_object('set', e->>'set', 'source', 'engine', 'added_at', e->>'added_at') end order by n)
                        from jsonb_array_elements(a) with ordinality u(e, n)), '[]'::jsonb),
    'updated_at', now());
  update tenants set question_library = out where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.question_library_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'hidden', jsonb_array_length(h), 'added', jsonb_array_length(a), 'learn', out->'learn'));
  return out;
end $$;
revoke all on function public.set_question_library(jsonb) from public, anon;
grant execute on function public.set_question_library(jsonb) to authenticated;

-- "Add to library", with the manager's wording. The console checks the six rules, and so does every phone when it loads.
create or replace function public.add_engine_question(p_key text, p_text text, p_topic text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t uuid := private.my_tenant(); lib jsonb; q record;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  select question_library into lib from tenants where id = t for update; -- two managers at once: one after the other
  select stage, rung, topic into q from engine_questions where tenant_id = t and key = p_key
     and not exists (select 1 from engine_question_choices c where c.tenant_id = t and c.key = p_key) limit 1;
  if not found then raise exception 'that question is no longer on the list' using errcode = '22023'; end if;
  lib := public.set_question_library(coalesce(lib, '{}'::jsonb) || jsonb_build_object('added',
    coalesce(lib->'added', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'id', 'co.e' || left(p_key, 16), 'set', 'discovery', 'source', 'engine', 'added_at', now(),
      'stage', q.stage, 'rung', q.rung, 'topic', coalesce(p_topic, q.topic), 'track', 'sales', 'text', p_text))));
  insert into engine_question_choices (tenant_id, key, choice, chosen_by) values (t, p_key, 'added', private.my_member());
  return lib;
end $$;
revoke all on function public.add_engine_question(text, text, text) from public, anon;
grant execute on function public.add_engine_question(text, text, text) to authenticated;
