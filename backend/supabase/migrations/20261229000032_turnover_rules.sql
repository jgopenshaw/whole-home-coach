-- Whole-Home Coach: turnover rules (0.47.0). Safe to run twice.
-- For five systems, the age from which a system is never rated better than a chosen rating; and the repair limit from
-- which a repair goes to a salesperson. Two levels, like the Home Health checks (migration 025): the company's own
-- (tenants.turnover_rules, managers and admins), else the platform's (platform admins), else the ones built into the
-- app (js/turnover-rules.js). Settings only: no customer data.

-- ---------- the shape, shared by both levels: a complete document, nothing else in it ----------
create or replace function private.whole_between(x jsonb, lo int, hi int) returns boolean
language sql immutable as $$
  select case when jsonb_typeof(x) = 'number'
              then (x #>> '{}')::numeric between lo and hi and (x #>> '{}')::numeric = trunc((x #>> '{}')::numeric)
              else false end
$$;

create or replace function private.check_turnover_rules(doc jsonb) returns void
language plpgsql immutable set search_path = public, private as $$
declare
  known constant text[] := array['wh_tank', 'softener', 'hvac', 'wh_tankless', 'panel'];
  k text; r jsonb;
begin
  if doc is null then return; end if;
  if jsonb_typeof(doc) <> 'object' or doc - array['systems', 'repair_limit', 'limit_per'] <> '{}'::jsonb
     or coalesce(jsonb_typeof(doc->'systems'), '') <> 'object' then
    raise exception 'the turnover rules are not valid' using errcode = '22023';
  end if;
  if (doc->'systems') - known <> '{}'::jsonb then raise exception 'unknown system' using errcode = '22023'; end if;
  foreach k in array known loop
    r := doc->'systems'->k;
    if r is null or jsonb_typeof(r) <> 'object' or r - array['age', 'rating'] <> '{}'::jsonb then
      raise exception '%: an age and a rating are needed', k using errcode = '22023';
    end if;
    if not coalesce(private.whole_between(r->'age', 1, 60), false) then
      raise exception '%: the age must be a whole number from 1 to 60', k using errcode = '22023';
    end if;
    if coalesce(r->>'rating', '') not in ('eye', 'plan') then
      raise exception '%: the rating is not valid', k using errcode = '22023';
    end if;
  end loop;
  if not coalesce(private.whole_between(doc->'repair_limit', 1, 100000), false) then
    raise exception 'the repair limit must be a whole number from 1 to 100,000' using errcode = '22023';
  end if;
  if coalesce(doc->>'limit_per', '') not in ('repair', 'trade') then
    raise exception 'what the limit counts is not valid' using errcode = '22023';
  end if;
end $$;

-- ---------- level 1: platform defaults ----------
alter table public.platform_defaults drop constraint if exists platform_defaults_key_check;
alter table public.platform_defaults add constraint platform_defaults_key_check
  check (key in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases', 'turnover_rules'));

-- as in migration 025, plus turnover_rules
create or replace function public.set_platform_default(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_value; x jsonb;
begin
  if not private.is_platform_admin() then raise exception 'platform admins only' using errcode = '42501'; end if;
  if p_key is null or p_key not in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases', 'turnover_rules') then raise exception 'unknown setting' using errcode = '22023'; end if;
  if v is not null and jsonb_typeof(v) = 'null' then v := null; end if;
  if p_key = 'hh_catalog' then
    perform private.check_hh_catalog(v);
    if v is not null then v := v || jsonb_build_object('updated_at', now()); end if;
  elsif p_key = 'turnover_rules' then
    perform private.check_turnover_rules(v);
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

-- ---------- level 2: the company's own rules ----------
alter table public.tenants add column if not exists turnover_rules jsonb;
comment on column public.tenants.turnover_rules is 'Company turnover rules (Admin > Turnover rules). Null = follow the platform default.';

create or replace function public.set_turnover_rules(p_rules jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_rules;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then raise exception 'managers and admins only' using errcode = '42501'; end if;
  if jsonb_typeof(v) = 'null' then v := null; end if;
  perform private.check_turnover_rules(v);
  update tenants set turnover_rules = v where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.turnover_rules_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'reset', v is null, 'rules', v));
  return v;
end $$;
revoke all on function public.set_turnover_rules(jsonb) from public, anon;
grant execute on function public.set_turnover_rules(jsonb) to authenticated;

create or replace function private.guard_turnover_rules() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.turnover_rules is distinct from old.turnover_rules and not private.is_server() then
    raise exception 'use set_turnover_rules to change the turnover rules' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_turnover_rules on public.tenants;
create trigger guard_turnover_rules before update on public.tenants for each row execute function private.guard_turnover_rules();

-- What the phones and the console load: the caller's own company's rules and the platform's.
create or replace function public.turnover_rules() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'company', (select turnover_rules from tenants where id = private.my_tenant()),
    'platform', (select value from platform_defaults where key = 'turnover_rules'))
  where auth.uid() is not null
$$;
revoke all on function public.turnover_rules() from public, anon;
grant execute on function public.turnover_rules() to authenticated;
