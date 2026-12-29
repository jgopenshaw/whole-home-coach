-- Whole-Home Coach: The Whole-Home Visit template (0.50.0). Safe to run twice.
-- 1. Lead cards: why homeowners call. Two levels, like the bundles (migration 033). Settings only: no customer data.
-- 2. Company details: the trades the company offers, how long the health check takes, and the table close rules.
-- 3. The Plumbing section of the health check.
-- 4. The table close: a salesperson asks, someone else in the company approves. The database checks the limit and who
--    approves, so the price can only move when both are right.

-- ---------- 1. lead cards ----------
create or replace function private.check_lead_cards(doc jsonb) returns void
language plpgsql immutable set search_path = public, private as $$
declare
  areas constant text[] := array['hvac', 'air', 'ins', 'elec', 'wh', 'plumb', 'water'];
  x jsonb; k text;
begin
  if doc is null then return; end if;
  if jsonb_typeof(doc) <> 'object' or doc - 'cards' <> '{}'::jsonb then
    raise exception 'the lead cards are not valid' using errcode = '22023';
  end if;
  perform private.check_bundle_list(doc->'cards', 'lead cards',
    array['id', 'name', 'say', 'ask', 'behind', 'bridge', 'base', 'first', 'then', 'on'], 30);
  for x in select * from jsonb_array_elements(doc->'cards') loop
    if not private.text_between(x->'name', 1, 60) or not private.text_between(x->'say', 1, 60)
       or not private.text_between(x->'ask', 1, 200) or not private.text_between(x->'behind', 0, 200)
       or not private.text_between(x->'bridge', 1, 300) then
      raise exception 'lead card %: a text is missing or too long', x->>'name' using errcode = '22023';
    end if;
    if jsonb_typeof(x->'base') <> 'string' or x->>'base' !~ '^[a-z0-9_]{0,30}$' or jsonb_typeof(x->'on') <> 'boolean' then
      raise exception 'lead card %: not valid', x->>'name' using errcode = '22023';
    end if;
    foreach k in array array['first', 'then'] loop
      if jsonb_typeof(x->k) <> 'array' then raise exception 'lead card %: the areas are not valid', x->>'name' using errcode = '22023'; end if;
    end loop;
    -- every area is in it once, and there is one to start with
    if jsonb_array_length(x->'first') = 0
       or (select array_agg(e order by e) from jsonb_array_elements_text((x->'first') || (x->'then')) e)
          is distinct from (select array_agg(a order by a) from unnest(areas) a) then
      raise exception 'lead card %: every area is needed once', x->>'name' using errcode = '22023';
    end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(doc->'cards') c where (c->>'on')::boolean) then
    raise exception 'at least one lead card has to be on' using errcode = '22023';
  end if;
end $$;

alter table public.platform_defaults drop constraint if exists platform_defaults_key_check;
alter table public.platform_defaults add constraint platform_defaults_key_check
  check (key in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases', 'turnover_rules', 'bundle_setup', 'lead_cards'));

-- as in migration 033, plus lead_cards
create or replace function public.set_platform_default(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_value; x jsonb;
begin
  if not private.is_platform_admin() then raise exception 'platform admins only' using errcode = '42501'; end if;
  if p_key is null or p_key not in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases', 'turnover_rules', 'bundle_setup', 'lead_cards') then raise exception 'unknown setting' using errcode = '22023'; end if;
  if v is not null and jsonb_typeof(v) = 'null' then v := null; end if;
  if p_key = 'hh_catalog' then
    perform private.check_hh_catalog(v);
    if v is not null then v := v || jsonb_build_object('updated_at', now()); end if;
  elsif p_key = 'turnover_rules' then
    perform private.check_turnover_rules(v);
  elsif p_key = 'bundle_setup' then
    perform private.check_bundle_setup(v);
  elsif p_key = 'lead_cards' then
    perform private.check_lead_cards(v);
  elsif p_key = 'ai_principles' then
    if v is not null and (jsonb_typeof(v) <> 'string' or char_length(v #>> '{}') > 12000) then raise exception 'principles: text up to 12,000 characters' using errcode = '22023'; end if;
    if v is not null and btrim(v #>> '{}') = '' then v := null; end if;
  else
    if v is not null then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 100 then raise exception 'phrases: a list of up to 100' using errcode = '22023'; end if;
      for x in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') not between 1 and 120 then raise exception 'phrases: each 1 to 120 characters' using errcode = '22023'; end if;
      end loop;
      if jsonb_array_length(v) = 0 then v := null; end if;
    end if;
  end if;
  if v is null then delete from platform_defaults where key = p_key;
  else insert into platform_defaults (key, value, updated_at) values (p_key, v, now())
       on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  insert into private.platform_log (user_id, key, cleared) values (auth.uid(), p_key, v is null);
  return v;
end $$;
revoke all on function public.set_platform_default(text, jsonb) from public, anon;
grant execute on function public.set_platform_default(text, jsonb) to authenticated;

alter table public.tenants add column if not exists lead_cards jsonb;
comment on column public.tenants.lead_cards is 'Why homeowners call: the cards picked in step 1 of The Whole-Home Visit (Admin > Lead cards). Null = follow the platform default.';

create or replace function public.set_lead_cards(p_cards jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_cards;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then raise exception 'managers and admins only' using errcode = '42501'; end if;
  if jsonb_typeof(v) = 'null' then v := null; end if;
  perform private.check_lead_cards(v);
  update tenants set lead_cards = v where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.lead_cards_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'reset', v is null, 'cards', v));
  return v;
end $$;
revoke all on function public.set_lead_cards(jsonb) from public, anon;
grant execute on function public.set_lead_cards(jsonb) to authenticated;

create or replace function private.guard_lead_cards() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.lead_cards is distinct from old.lead_cards and not private.is_server() then
    raise exception 'use set_lead_cards to change the lead cards' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_lead_cards on public.tenants;
create trigger guard_lead_cards before update on public.tenants for each row execute function private.guard_lead_cards();

-- What the phones and the console load: the caller's own company's cards and the platform's.
create or replace function public.lead_cards() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'company', (select lead_cards from tenants where id = private.my_tenant()),
    'platform', (select value from platform_defaults where key = 'lead_cards'))
  where auth.uid() is not null
$$;
revoke all on function public.lead_cards() from public, anon;
grant execute on function public.lead_cards() to authenticated;

-- ---------- 2. company details (as in migration 026, plus the new ones) ----------
create or replace function private.company_text_max(k text) returns int
language sql immutable as $$
  select case k
    when 'company_name' then 120 when 'typical_appointment_length' then 60
    when 'company_story_facts' then 800 when 'company_story_effect' then 600 when 'company_promise' then 600
    when 'price_range_low' then 20 when 'price_range_typical' then 20 when 'price_range_high' then 20
    when 'office_call_label' then 60 when 'health_check_time' then 60 end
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
                 'health_check_time','trades_offered','table_close_pct','table_close_approver','updated_at') then
      raise exception 'not a company detail: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  -- the text details
  for k in select unnest(array['company_name','typical_appointment_length','company_story_facts','company_story_effect',
                               'company_promise','price_range_low','price_range_typical','price_range_high','office_call_label',
                               'health_check_time']) loop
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
  -- the trades this company offers, in a fixed order
  x := coalesce(p->'trades_offered', '[]'::jsonb);
  if jsonb_typeof(x) <> 'array' or exists (select 1 from jsonb_array_elements(x) e
      where jsonb_typeof(e) <> 'string' or e #>> '{}' not in ('hvac', 'plumbing', 'water', 'electrical', 'insulation')) then
    raise exception 'the trades you offer are not valid' using errcode = '22023';
  end if;
  out := out || jsonb_build_object('trades_offered', coalesce((select jsonb_agg(t order by n)
    from unnest(array['hvac', 'plumbing', 'water', 'electrical', 'insulation']) with ordinality u(t, n) where x ? t), '[]'::jsonb));
  -- the table close: the most a price can move, and who approves
  x := coalesce(p->'table_close_pct', '3'::jsonb);
  if not private.num_between(x, 0, 25) then raise exception 'the most a price can move is 0 to 25 percent' using errcode = '22023'; end if;
  out := out || jsonb_build_object('table_close_pct', x);
  if coalesce(p->>'table_close_approver', 'manager') not in ('manager', 'lead') then
    raise exception 'who can approve a table close is not valid' using errcode = '22023';
  end if;
  out := out || jsonb_build_object('table_close_approver', coalesce(p->>'table_close_approver', 'manager'));
  out := out || jsonb_build_object('updated_at', now());
  update tenants set company_profile = out where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.company_profile_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(),
              'filled', (select count(*) from jsonb_each(out) j where j.key not in ('updated_at', 'table_close_pct', 'table_close_approver')
                         and ((jsonb_typeof(j.value) = 'string' and j.value #>> '{}' <> '') or (jsonb_typeof(j.value) = 'array' and jsonb_array_length(j.value) > 0)))));
  return out;
end $$;
revoke all on function public.set_company_profile(jsonb) from public, anon;
grant execute on function public.set_company_profile(jsonb) to authenticated;

create or replace function public.ask_company_detail(p_key text) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  if private.my_tenant() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_key is null or p_key not in ('company_name','typical_appointment_length','company_story_facts','company_story_effect',
     'company_promise','proof_points','lead_sources','price_range_low','price_range_typical','price_range_high','office_call_label',
     'trades_offered','health_check_time') then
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

-- ---------- 3. the Plumbing section (as in migration 025, plus 'plumb') ----------
create or replace function private.check_hh_catalog(doc jsonb) returns void
language plpgsql immutable as $$
declare s record; f record; o record; c jsonb; x jsonb; nsec int := 0; ncust int;
begin
  if doc is null or jsonb_typeof(doc) = 'null' then return; end if;
  if jsonb_typeof(doc) <> 'object' then raise exception 'the checks must be an object' using errcode = '22023'; end if;
  if octet_length(doc::text) > 200000 then raise exception 'the checks are too large' using errcode = '22023'; end if;
  if doc ? 'sections' and jsonb_typeof(doc->'sections') <> 'object' then raise exception 'sections must be an object' using errcode = '22023'; end if;
  for s in select key, value from jsonb_each(coalesce(doc->'sections', '{}'::jsonb)) loop
    nsec := nsec + 1;
    if s.key not in ('hvac','air','wh','plumb','water','ins','load','elec') then raise exception 'unknown section %', left(s.key, 20) using errcode = '22023'; end if;
    if jsonb_typeof(s.value) <> 'object' then raise exception 'section % is not valid', s.key using errcode = '22023'; end if;
    if char_length(coalesce(s.value->>'name', '')) > 60 or char_length(coalesce(s.value->>'goal', '')) > 400 or char_length(coalesce(s.value->>'coach', '')) > 400 then
      raise exception 'section %: text too long', s.key using errcode = '22023'; end if;
    if s.value ? 'w' and (jsonb_typeof(s.value->'w') <> 'number' or (s.value->>'w')::numeric not between 0 and 100) then
      raise exception 'section %: weight must be 0 to 100', s.key using errcode = '22023'; end if;
    if s.value ? 'order' then
      if jsonb_typeof(s.value->'order') <> 'array' or jsonb_array_length(s.value->'order') > 80 then raise exception 'section %: order is not valid', s.key using errcode = '22023'; end if;
      for x in select * from jsonb_array_elements(s.value->'order') loop
        if jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[A-Za-z0-9_]{1,30}$' then raise exception 'section %: order is not valid', s.key using errcode = '22023'; end if;
      end loop;
    end if;
    if s.value ? 'fields' and jsonb_typeof(s.value->'fields') <> 'object' then raise exception 'section %: fields is not valid', s.key using errcode = '22023'; end if;
    for f in select key, value from jsonb_each(coalesce(s.value->'fields', '{}'::jsonb)) loop
      if f.key !~ '^[A-Za-z0-9_]{1,30}$' or jsonb_typeof(f.value) <> 'object'
         or (f.value ? 'hide' and jsonb_typeof(f.value->'hide') <> 'boolean')
         or coalesce(f.value->>'roles', 'both') not in ('both', 'tech', 'sales')
         or char_length(coalesce(f.value->>'l', '')) > 120 or char_length(coalesce(f.value->>'u', '')) > 30 then
        raise exception 'check % is not valid', left(f.key, 30) using errcode = '22023';
      end if;
      if f.value ? 'o' then
        if jsonb_typeof(f.value->'o') <> 'object' then raise exception 'check %: options are not valid', f.key using errcode = '22023'; end if;
        for o in select key, value from jsonb_each(f.value->'o') loop
          if o.key !~ '^[A-Za-z0-9_.-]{1,30}$' or jsonb_typeof(o.value) <> 'object'
             or char_length(coalesce(o.value->>'l', '')) > 80 or char_length(coalesce(o.value->>'t', '')) > 200
             or (o.value ? 'd' and (jsonb_typeof(o.value->'d') <> 'number' or (o.value->>'d')::numeric not between 0 and 100)) then
            raise exception 'check %: an option is not valid', f.key using errcode = '22023';
          end if;
        end loop;
      end if;
      perform private.check_rules(f.value->'rules', 'check ' || f.key);
    end loop;
    if s.value ? 'custom' then
      if jsonb_typeof(s.value->'custom') <> 'array' or jsonb_array_length(s.value->'custom') > 40 then raise exception 'section %: up to 40 added checks', s.key using errcode = '22023'; end if;
      for c in select * from jsonb_array_elements(s.value->'custom') loop
        if jsonb_typeof(c) <> 'object'
           or coalesce(c->>'k', '') !~ '^c_[a-z0-9]{2,20}$'
           or char_length(btrim(coalesce(c->>'l', ''))) not between 1 and 120
           or coalesce(c->>'t', '') not in ('num', 'seg', 'sel', 'flags', 'pf')
           or coalesce(c->>'roles', 'both') not in ('both', 'tech', 'sales')
           or char_length(coalesce(c->>'u', '')) > 30 then
          raise exception 'an added check is not valid: %', left(coalesce(c->>'l', ''), 60) using errcode = '22023';
        end if;
        if c ? 'o' then
          if jsonb_typeof(c->'o') <> 'array' or jsonb_array_length(c->'o') > 20 then raise exception 'added check %: up to 20 options', c->>'k' using errcode = '22023'; end if;
          for x in select * from jsonb_array_elements(c->'o') loop
            if jsonb_typeof(x) <> 'object' or coalesce(x->>'v', '') !~ '^[a-z0-9_]{1,30}$'
               or char_length(btrim(coalesce(x->>'l', ''))) not between 1 and 80 or char_length(coalesce(x->>'t', '')) > 200
               or (x ? 'd' and (jsonb_typeof(x->'d') <> 'number' or (x->>'d')::numeric not between 0 and 100)) then
              raise exception 'added check %: an option is not valid', c->>'k' using errcode = '22023';
            end if;
          end loop;
        end if;
        perform private.check_rules(c->'rules', 'added check ' || (c->>'k'));
      end loop;
    end if;
  end loop;
end $$;

-- ---------- 4. the table close ----------
-- One row for each time a salesperson asks. The app never writes here directly: only the functions below do.
create table if not exists public.price_requests (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  visit_id     uuid,          -- the visit on the iPad; it may reach the database after the request does
  member_id    uuid not null references public.members(id) on delete cascade,
  team_id      uuid references public.teams(id) on delete set null,
  option_name  text not null,
  original     numeric(12,2) not null check (original > 0),
  off          numeric(12,2) not null check (off > 0 and off < original),
  max_pct      numeric(5,2) not null,
  reason       text not null,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'withdrawn')),
  asked_at     timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references public.members(id) on delete set null,
  decided_name text
);
create index if not exists price_requests_open on public.price_requests (tenant_id, asked_at desc) where status = 'pending';
create index if not exists price_requests_visit on public.price_requests (visit_id);
alter table public.price_requests enable row level security;
drop policy if exists read on public.price_requests;
create policy read on public.price_requests for select to authenticated using (private.can_see(tenant_id, member_id, team_id));
revoke all on public.price_requests from anon, authenticated;
grant select on public.price_requests to authenticated;

-- a visit that is deleted takes its requests with it
create or replace function private.drop_price_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from price_requests where visit_id = old.id and tenant_id = old.tenant_id;
  return old;
end $$;
drop trigger if exists drop_price_requests on public.interactions;
create trigger drop_price_requests after delete on public.interactions for each row execute function private.drop_price_requests();

create or replace function private.table_close_pct(t uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((company_profile->>'table_close_pct')::numeric, 3) from tenants where id = t
$$;
/* May the caller answer this person's request? Managers and admins, and pod leaders for their own pod when the company
   allows it. Never their own. */
create or replace function private.may_answer_price(r public.price_requests) returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(r.tenant_id = private.my_tenant() and r.member_id <> private.my_member() and (
    private.my_role() in ('manager', 'admin')
    or (private.my_role() = 'lead' and r.team_id = private.my_team()
        and (select company_profile->>'table_close_approver' = 'lead' from tenants where id = r.tenant_id))), false)
$$;
revoke all on function private.table_close_pct(uuid), private.may_answer_price(public.price_requests) from public, anon, authenticated;

create or replace function private.price_request_json(r public.price_requests) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', r.id, 'visit', r.visit_id, 'option', r.option_name, 'original', r.original, 'off', r.off,
    'price', r.original - r.off, 'max', round(r.original * r.max_pct / 100, 2), 'reason', r.reason, 'status', r.status,
    'asked_at', r.asked_at, 'decided_at', r.decided_at, 'by', r.decided_name)
$$;

create or replace function public.ask_table_close(p_visit uuid, p_option text, p_original numeric, p_off numeric, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  me members;
  pct numeric;
  r price_requests;
begin
  me := private.me();
  if coalesce(me.role, '') <> 'sales' then raise exception 'only a salesperson can ask for a table close' using errcode = '42501'; end if;
  if not coalesce(p_original > 0 and p_original <= 10000000 and p_off > 0 and p_off < p_original, false) then
    raise exception 'the amount is not valid' using errcode = '22023';
  end if;
  pct := private.table_close_pct(me.tenant_id);
  if p_off > round(p_original * pct / 100, 2) then
    raise exception 'the most this price can move is %', to_char(round(p_original * pct / 100, 2), 'FM$999,999,990.00') using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'say why it is real, in up to 300 characters' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_option, ''))) not between 1 and 80 then raise exception 'the option is not valid' using errcode = '22023'; end if;
  -- one request at a time for a visit
  update price_requests set status = 'withdrawn' where member_id = me.id and visit_id is not distinct from p_visit and status in ('pending', 'approved');
  insert into price_requests (tenant_id, visit_id, member_id, team_id, option_name, original, off, max_pct, reason)
    values (me.tenant_id, p_visit, me.id, me.team_id, btrim(p_option), p_original, p_off, pct, btrim(p_reason)) returning * into r;
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (me.tenant_id, 'price.asked', 'price_requests', r.id::text, jsonb_build_object('by', me.id, 'original', r.original, 'off', r.off));
  return private.price_request_json(r);
end $$;

create or replace function public.answer_table_close(p_id uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare r price_requests;
begin
  select * into r from price_requests where id = p_id and tenant_id = private.my_tenant() for update;
  if r.id is null or not private.may_answer_price(r) then raise exception 'you cannot answer this request' using errcode = '42501'; end if;
  if p_approve is null then raise exception 'approve it or keep the price' using errcode = '22023'; end if;
  if r.status <> 'pending' then raise exception 'this request is no longer open' using errcode = '22023'; end if;
  if r.asked_at < now() - interval '12 hours' then raise exception 'this request is too old; they can ask again' using errcode = '22023'; end if;
  if p_approve and r.off > round(r.original * private.table_close_pct(r.tenant_id) / 100, 2) then
    raise exception 'this is more than your company allows now' using errcode = '22023';
  end if;
  update price_requests set status = case when p_approve then 'approved' else 'denied' end, decided_at = now(),
    decided_by = private.my_member(), decided_name = (select full_name from members where id = private.my_member())
    where id = r.id returning * into r;
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (r.tenant_id, 'price.answered', 'price_requests', r.id::text,
            jsonb_build_object('by', r.decided_by, 'status', r.status, 'original', r.original, 'off', r.off));
  return private.price_request_json(r);
end $$;

-- The salesperson's own: how it stands, and taking it back (they picked another option, or changed what is in it).
create or replace function public.table_close_status(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select private.price_request_json(r) from price_requests r
  where r.id = p_id and r.tenant_id = private.my_tenant() and r.member_id = private.my_member()
$$;
create or replace function public.withdraw_table_close(p_id uuid) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  update price_requests set status = 'withdrawn'
    where id = p_id and tenant_id = private.my_tenant() and member_id = private.my_member() and status in ('pending', 'approved');
  return found;
end $$;

-- The console: the requests waiting for the caller's answer, oldest first.
create or replace function public.open_table_closes() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(private.price_request_json(r) || jsonb_build_object('who', m.full_name) order by r.asked_at), '[]'::jsonb)
  from price_requests r join members m on m.id = r.member_id
  where r.status = 'pending' and r.asked_at > now() - interval '12 hours' and private.may_answer_price(r)
$$;
revoke all on function public.ask_table_close(uuid, text, numeric, numeric, text), public.answer_table_close(uuid, boolean),
  public.table_close_status(uuid), public.withdraw_table_close(uuid), public.open_table_closes() from public, anon;
grant execute on function public.ask_table_close(uuid, text, numeric, numeric, text), public.answer_table_close(uuid, boolean),
  public.table_close_status(uuid), public.withdraw_table_close(uuid), public.open_table_closes() to authenticated;
