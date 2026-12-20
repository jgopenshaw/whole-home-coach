-- Whole-Home Coach: the company's question library (upgrade 31).
-- Managers and admins can hide built-in questions and add their own wording, from Settings > Question library.
-- Shape: {"hidden": ["frame.general.-.s1", ...], "added": [{"id": "co.1", "stage": "frame", "topic": "general",
--          "rung": null, "track": "sales", "text": "...", "fit": ["driver"]}], "updated_at": "..."}
-- The console checks each added question against the six rules before saving; every phone checks again when it
-- loads the library and drops any that fail. Must-asks are not in the library and cannot be hidden.
-- Company wording, not customer data: readable by everyone in the company (the phones need it).
alter table public.tenants add column if not exists question_library jsonb not null default '{}'::jsonb;
comment on column public.tenants.question_library is 'Company question library: built-in questions hidden and company questions added (Question Engine).';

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
  out := jsonb_build_object('hidden', h,
    'added', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'stage', e->>'stage', 'topic', e->>'topic', 'rung', e->'rung', 'track', e->>'track',
                        'text', btrim(e->>'text'), 'fit', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(coalesce(e->'fit', '[]')) f
                                                                     where f in ('driver','socializer','relater','analytical','ready','disengaged')), '[]'::jsonb)) order by n)
                        from jsonb_array_elements(a) with ordinality u(e, n)), '[]'::jsonb),
    'updated_at', now());
  update tenants set question_library = out where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.question_library_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'hidden', jsonb_array_length(h), 'added', jsonb_array_length(a)));
  return out;
end $$;
revoke all on function public.set_question_library(jsonb) from public, anon;
grant execute on function public.set_question_library(jsonb) to authenticated;

-- A direct edit of the tenants row cannot change it, only set_question_library (checked and logged).
create or replace function private.guard_question_library() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.question_library is distinct from old.question_library and not private.is_server() then
    raise exception 'use set_question_library to change the question library' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_question_library on public.tenants;
create trigger guard_question_library before update on public.tenants for each row execute function private.guard_question_library();
