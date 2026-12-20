-- Whole-Home Coach: the admin console (0.34.0).
-- Two levels of settings:
--   1. Platform defaults, set by a platform admin for every company: the Home Health checks, the AI guiding
--      principles and phrases the AI never uses. Platform admins are listed in private.platform_admins, which
--      no app user can write: add one from the SQL editor (see docs/ADMIN_CONSOLE.md). The members role
--      'platform' does NOT grant this, because company admins can set member roles.
--   2. Each company's own copy, set by its managers and admins: tenants.hh_catalog (Home Health checks), and
--      the existing ai_principles / ai_company_facts / ai_avoid_phrases.
-- A company that has not customized a setting follows the platform default; with no platform default, the
-- built-in one. Phrases never used are combined: the platform list plus the company's own.
-- Settings are company wording, not customer data: nothing here holds customer words.

-- ---------- platform admins (no app access at all) ----------
create table if not exists private.platform_admins (
  user_id  uuid primary key,
  note     text,
  added_at timestamptz not null default now()
);
revoke all on private.platform_admins from public, anon, authenticated;

create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, private as $$
  select auth.uid() is not null and exists (select 1 from private.platform_admins where user_id = auth.uid())
$$;
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, private as $$ select private.is_platform_admin() $$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- ---------- the Home Health checks document: shape checks shared by both levels ----------
-- {"sections": {"hvac": {"name","goal","coach","w","order":[keys],
--     "fields": {"<key>": {"hide","roles","l","u","o": {"<value>": {"l","d","t"}}, "rules": [[op, value, points, text]]}},
--     "custom": [{"k":"c_x","l","t":"num|seg|sel|flags|pf","u","roles","o":[{"v","l","d","t"}],"rules":[...]}]}}}
create or replace function private.check_rules(r jsonb, what text) returns void
language plpgsql immutable as $$
declare q jsonb;
begin
  if r is null or jsonb_typeof(r) = 'null' then return; end if;
  if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) > 6 then raise exception '%: up to 6 scoring rules', what using errcode = '22023'; end if;
  for q in select * from jsonb_array_elements(r) loop
    if jsonb_typeof(q) <> 'array' or jsonb_array_length(q) <> 4
       or coalesce(q->>0, '') not in ('>', '>=', '<', '<=')
       or jsonb_typeof(q->1) <> 'number' or jsonb_typeof(q->2) <> 'number'
       or (q->>2)::numeric not between 0 and 100
       or jsonb_typeof(q->3) <> 'string' or char_length(q->>3) > 200 then
      raise exception '%: a scoring rule is not valid', what using errcode = '22023';
    end if;
  end loop;
end $$;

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
    if s.key not in ('hvac','air','wh','water','ins','load','elec') then raise exception 'unknown section %', left(s.key, 20) using errcode = '22023'; end if;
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

-- ---------- level 1: platform defaults ----------
create table if not exists public.platform_defaults (
  key        text primary key check (key in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases')),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.platform_defaults enable row level security;
-- every signed-in user reads them (phones need the checks; they hold no customer data); nobody writes directly
drop policy if exists read_all on public.platform_defaults;
create policy read_all on public.platform_defaults for select to authenticated using (true);
grant select on public.platform_defaults to authenticated;

create table if not exists private.platform_log (
  id bigserial primary key, at timestamptz not null default now(), user_id uuid, key text, cleared boolean
);
revoke all on private.platform_log from public, anon, authenticated;

create or replace function public.set_platform_default(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_value; x jsonb;
begin
  if not private.is_platform_admin() then raise exception 'platform admins only' using errcode = '42501'; end if;
  if p_key not in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases') then raise exception 'unknown setting' using errcode = '22023'; end if;
  if v is not null and jsonb_typeof(v) = 'null' then v := null; end if;
  if p_key = 'hh_catalog' then
    perform private.check_hh_catalog(v);
    if v is not null then v := v || jsonb_build_object('updated_at', now()); end if;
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

-- ---------- level 2: the company's own Home Health checks ----------
alter table public.tenants add column if not exists hh_catalog jsonb;
comment on column public.tenants.hh_catalog is 'Company Home Health checks (admin console). Null = follow the platform default.';

create or replace function public.set_hh_catalog(p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_doc;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then raise exception 'managers and admins only' using errcode = '42501'; end if;
  if v is not null and (jsonb_typeof(v) = 'null' or v = '{}'::jsonb) then v := null; end if;
  perform private.check_hh_catalog(v);
  if v is not null then v := v || jsonb_build_object('updated_at', now()); end if;
  update tenants set hh_catalog = v where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.hh_catalog_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'reset', v is null,
                               'sections', coalesce((select count(*) from jsonb_object_keys(coalesce(v->'sections', '{}'::jsonb))), 0)));
  return v;
end $$;
revoke all on function public.set_hh_catalog(jsonb) from public, anon;
grant execute on function public.set_hh_catalog(jsonb) to authenticated;

create or replace function private.guard_hh_catalog() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.hh_catalog is distinct from old.hh_catalog and not private.is_server() then
    raise exception 'use set_hh_catalog to change the Home Health checks' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_hh_catalog on public.tenants;
create trigger guard_hh_catalog before update on public.tenants for each row execute function private.guard_hh_catalog();

-- What the phones and the console load: the company's checks if it has its own, else the platform default.
create or replace function public.hh_catalog() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'company', (select hh_catalog from tenants where id = private.my_tenant()),
    'platform', (select value from platform_defaults where key = 'hh_catalog'),
    'platform_at', (select updated_at from platform_defaults where key = 'hh_catalog'))
  where auth.uid() is not null
$$;
revoke all on function public.hh_catalog() from public, anon;
grant execute on function public.hh_catalog() to authenticated;
