-- Whole-Home Coach: the learning loop (upgrade 33).
-- After each scored call the rescore function records which library questions were asked and what each answer opened
-- (a vivid word, a number, a person, a past event, a worry...). Question ids, buyer types and counts only: never what
-- anyone said. Company data, kept with the company: not part of the shared learning store (learning.*).
-- question_yield() gives every phone and console of the company the totals; the Question Engine then ranks the
-- questions that open homeowners up on this company's calls a little higher, and the ones that don't a little lower,
-- once a question has 8 or more answers. A manager can turn that off in Settings > Question library ("learn").

create table if not exists public.question_uses (
  id              bigint generated always as identity primary key,
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  interaction_id  uuid not null references public.interactions(id) on delete cascade,
  question_id     text not null check (question_id ~ '^[a-z0-9_.-]{1,60}$'),
  track           text not null check (track in ('sales', 'tech')),
  buyer           text not null check (buyer in ('neutral', 'driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged')),
  answered        boolean not null,
  opened          boolean not null,                 -- the answer had at least one door in it
  doors           smallint not null default 0 check (doors between 0 and 20),
  real_answer     boolean not null default false,   -- more than a "fine"
  open_question   boolean not null default true,    -- passed the six rules as asked
  created_at      timestamptz not null default now()
);
create index if not exists question_uses_tenant on public.question_uses (tenant_id, created_at desc);
create index if not exists question_uses_interaction on public.question_uses (interaction_id);
alter table public.question_uses enable row level security;
-- no policies: only the server writes (service role), and people read the totals through question_yield()

-- what each question opened on this company's calls, for the engine and the console
create or replace function public.question_yield(p_days integer default 180) returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select private.my_tenant() id),
  u as (select q.question_id, q.buyer, q.opened from question_uses q
         where q.tenant_id = (select id from t) and q.answered
           and q.created_at >= now() - make_interval(days => greatest(7, least(coalesce(p_days, 180), 730)))),
  per as (select question_id, count(*) n, count(*) filter (where opened) o from u group by question_id),
  byb as (select question_id, jsonb_object_agg(buyer, jsonb_build_array(n, o)) by from
            (select question_id, buyer, count(*) n, count(*) filter (where opened) o from u where buyer <> 'neutral' group by question_id, buyer) x group by question_id)
  select case when (select id from t) is null then null else jsonb_build_object(
    'on', coalesce((select (question_library->>'learn')::boolean from tenants where id = (select id from t)), true),
    'days', greatest(7, least(coalesce(p_days, 180), 730)),
    'calls', (select count(distinct interaction_id) from question_uses where tenant_id = (select id from t) and created_at >= now() - make_interval(days => greatest(7, least(coalesce(p_days, 180), 730)))),
    'questions', coalesce((select jsonb_object_agg(per.question_id, jsonb_build_object('n', per.n, 'opened', per.o, 'by', coalesce(byb.by, '{}'::jsonb)))
                             from per left join byb on byb.question_id = per.question_id), '{}'::jsonb)
  ) end
$$;
revoke all on function public.question_yield(integer) from public, anon;
grant execute on function public.question_yield(integer) to authenticated;

-- set_question_library keeps the "learn" switch (default on)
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
       or (x->>'rung' is not null and x->>'rung' not in ('facts','effect','future','tie')) then
      raise exception 'a company question is not valid: %', left(coalesce(x->>'text', ''), 80) using errcode = '22023';
    end if;
  end loop;
  if p_lib ? 'learn' and jsonb_typeof(p_lib->'learn') <> 'boolean' then raise exception 'learn must be true or false' using errcode = '22023'; end if;
  out := jsonb_build_object('hidden', h, 'learn', coalesce((p_lib->>'learn')::boolean, true),
    'added', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'stage', e->>'stage', 'topic', e->>'topic', 'rung', e->'rung', 'track', e->>'track',
                        'text', btrim(e->>'text'), 'fit', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(coalesce(e->'fit', '[]')) f
                                                                     where f in ('driver','socializer','relater','analytical','ready','disengaged')), '[]'::jsonb)) order by n)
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
