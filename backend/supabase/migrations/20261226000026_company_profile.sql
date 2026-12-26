-- Whole-Home Coach: company details for templates (Expert in the Room, PR 2).
-- Admins fill these once per company (console: Admin › Company details). Template text uses them as placeholders,
-- like {{company_name}}; on the phone an empty one shows a "Fill this in" marker.
-- Shape: {"company_name": "...", "company_story_facts": "...", "company_story_effect": "...", "company_promise": "...",
--         "proof_points": ["..."], "lead_sources": [{"name": "...", "partner": false}],
--         "typical_appointment_length": "...", "price_range_low": "...", "price_range_typical": "...",
--         "price_range_high": "...", "office_call_label": "...", "updated_at": "..."}
-- Company wording, not customer data: readable by everyone in the company (the phones need it), changed only by
-- managers and admins through set_company_profile (checked and logged). Reps can ask for a missing detail with
-- ask_company_detail; managers see the asks with company_detail_asks.
alter table public.tenants add column if not exists company_profile jsonb not null default '{}'::jsonb;
comment on column public.tenants.company_profile is 'Company details used by process templates (Admin › Company details).';

create or replace function private.company_text_max(k text) returns int
language sql immutable as $$
  select case k
    when 'company_name' then 120 when 'typical_appointment_length' then 60
    when 'company_story_facts' then 800 when 'company_story_effect' then 600 when 'company_promise' then 600
    when 'price_range_low' then 20 when 'price_range_typical' then 20 when 'price_range_high' then 20
    when 'office_call_label' then 60 end
$$;

create or replace function public.set_company_profile(p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare p jsonb := coalesce(p_profile, '{}'::jsonb);
        k text;
        x jsonb;
        out jsonb := '{}'::jsonb;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'company details must be an object' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('company_name','typical_appointment_length','company_story_facts','company_story_effect','company_promise',
                 'proof_points','lead_sources','price_range_low','price_range_typical','price_range_high','office_call_label',
                 'updated_at') then
      raise exception 'not a company detail: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  -- the text details
  for k in select unnest(array['company_name','typical_appointment_length','company_story_facts','company_story_effect',
                               'company_promise','price_range_low','price_range_typical','price_range_high','office_call_label']) loop
    if p ? k then
      if jsonb_typeof(p->k) <> 'string' then raise exception '% must be text', k using errcode = '22023'; end if;
      if char_length(btrim(p->>k)) > private.company_text_max(k) then
        raise exception '% is too long (at most % characters)', k, private.company_text_max(k) using errcode = '22023';
      end if;
      out := out || jsonb_build_object(k, btrim(p->>k));
    else
      out := out || jsonb_build_object(k, '');
    end if;
  end loop;
  -- proof points: up to 12 short lines
  x := coalesce(p->'proof_points', '[]'::jsonb);
  if jsonb_typeof(x) <> 'array' or jsonb_array_length(x) > 12 then raise exception 'proof points: a list of at most 12' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(x) e where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) > 120) then
    raise exception 'a proof point is not valid (text, at most 120 characters)' using errcode = '22023';
  end if;
  out := out || jsonb_build_object('proof_points', coalesce((select jsonb_agg(btrim(e #>> '{}') order by n)
    from jsonb_array_elements(x) with ordinality u(e, n) where btrim(e #>> '{}') <> ''), '[]'::jsonb));
  -- lead sources: up to 12, each a name and whether it is a partner
  x := coalesce(p->'lead_sources', '[]'::jsonb);
  if jsonb_typeof(x) <> 'array' or jsonb_array_length(x) > 12 then raise exception 'lead sources: a list of at most 12' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(x) e
             where jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'name') is distinct from 'string'
                or char_length(btrim(e->>'name')) > 60
                or (e ? 'partner' and jsonb_typeof(e->'partner') <> 'boolean')) then
    raise exception 'a lead source is not valid (a name of at most 60 characters, and partner true or false)' using errcode = '22023';
  end if;
  out := out || jsonb_build_object('lead_sources', coalesce((select jsonb_agg(jsonb_build_object('name', btrim(e->>'name'),
    'partner', coalesce((e->>'partner')::boolean, false)) order by n)
    from jsonb_array_elements(x) with ordinality u(e, n) where btrim(e->>'name') <> ''), '[]'::jsonb));
  out := out || jsonb_build_object('updated_at', now());
  update tenants set company_profile = out where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.company_profile_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(),
              'filled', (select count(*) from jsonb_each(out) j where j.key <> 'updated_at'
                         and ((jsonb_typeof(j.value) = 'string' and j.value #>> '{}' <> '') or (jsonb_typeof(j.value) = 'array' and jsonb_array_length(j.value) > 0)))));
  return out;
end $$;
revoke all on function public.set_company_profile(jsonb) from public, anon;
grant execute on function public.set_company_profile(jsonb) to authenticated;

-- A direct edit of the tenants row cannot change it, only set_company_profile (checked and logged).
create or replace function private.guard_company_profile() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.company_profile is distinct from old.company_profile and not private.is_server() then
    raise exception 'use set_company_profile to change the company details' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_company_profile on public.tenants;
create trigger guard_company_profile before update on public.tenants for each row execute function private.guard_company_profile();

-- "Remind my manager": anyone in the company can ask for a missing detail. Once a day per detail per person.
create or replace function public.ask_company_detail(p_key text) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  if private.my_tenant() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_key is null or p_key not in ('company_name','typical_appointment_length','company_story_facts','company_story_effect',
     'company_promise','proof_points','lead_sources','price_range_low','price_range_typical','price_range_high','office_call_label') then
    raise exception 'not a company detail' using errcode = '22023';
  end if;
  if exists (select 1 from events where tenant_id = private.my_tenant() and type = 'settings.company_detail_asked'
             and payload->>'key' = p_key and payload->>'by' = private.my_member()::text and created_at > now() - interval '1 day') then
    return false;
  end if;
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.company_detail_asked', 'tenants', private.my_tenant()::text,
            jsonb_build_object('key', p_key, 'by', private.my_member()));
  return true;
end $$;
revoke all on function public.ask_company_detail(text) from public, anon;
grant execute on function public.ask_company_detail(text) to authenticated;

-- For managers and admins: how many times each detail was asked for since the details were last saved.
create or replace function public.company_detail_asks() returns table (key text, n int)
language sql stable security definer set search_path = public, private as $$
  select e.payload->>'key', count(*)::int
  from events e, tenants t
  where coalesce(private.my_role() in ('manager', 'admin'), false)
    and t.id = private.my_tenant() and e.tenant_id = t.id
    and e.type = 'settings.company_detail_asked'
    and e.created_at > coalesce((t.company_profile->>'updated_at')::timestamptz, '-infinity'::timestamptz)
  group by 1
$$;
revoke all on function public.company_detail_asks() from public, anon;
grant execute on function public.company_detail_asks() to authenticated;
