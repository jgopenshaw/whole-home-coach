-- Whole-Home Coach: bundles and bonuses (0.48.0). Safe to run twice.
-- The projects a company bundles, their prices, the free bonuses by tier, the rebates and the estimate's terms. Two
-- levels, like the turnover rules (migration 032): the company's own (tenants.bundle_setup, managers and admins), else the
-- platform's (platform admins), else the one built into the app (js/bundles.js). A company without its own never sees the
-- platform's prices: the app takes them out. Settings only: no customer data.

-- ---------- the shape, shared by both levels: a complete document, nothing else in it ----------
create or replace function private.num_between(x jsonb, lo numeric, hi numeric) returns boolean
language sql immutable as $$
  select case when jsonb_typeof(x) = 'number' then (x #>> '{}')::numeric between lo and hi else false end
$$;
create or replace function private.text_between(x jsonb, lo int, hi int) returns boolean
language sql immutable as $$
  select case when jsonb_typeof(x) = 'string' then char_length(btrim(x #>> '{}')) between lo and hi else false end
$$;

-- one list of the setup: complete rows, each with its own id
create or replace function private.check_bundle_list(l jsonb, what text, keys text[], most int) returns void
language plpgsql immutable set search_path = public, private as $$
declare x jsonb; seen text[] := '{}';
begin
  if coalesce(jsonb_typeof(l), '') <> 'array' or jsonb_array_length(l) > most then
    raise exception '%: a list of up to % is needed', what, most using errcode = '22023';
  end if;
  for x in select * from jsonb_array_elements(l) loop
    if jsonb_typeof(x) <> 'object' or not x ?& keys or x - keys <> '{}'::jsonb then
      raise exception '%: a row is not valid', what using errcode = '22023';
    end if;
    if jsonb_typeof(x->'id') <> 'string' or x->>'id' !~ '^[a-z0-9_]{1,30}$' or x->>'id' = any (seen) then
      raise exception '%: a row has no id of its own', what using errcode = '22023';
    end if;
    if not private.text_between(x->'name', 1, 80) then
      raise exception '%: each needs a name of up to 80 characters', what using errcode = '22023';
    end if;
    seen := seen || (x->>'id');
  end loop;
end $$;

create or replace function private.check_bundle_setup(doc jsonb) returns void
language plpgsql immutable set search_path = public, private as $$
declare
  findings constant text[] := array['hvac', 'ins', 'wh', 'water', 'elec', 'dust', 'filter', 'nowater', 'nosurge', 'always'];
  x jsonb; k text;
begin
  if doc is null then return; end if;
  if jsonb_typeof(doc) <> 'object'
     or doc - array['projects', 'bonuses', 'tiers', 'days', 'rebates', 'sys', 'stage', 'finance', 'design'] <> '{}'::jsonb
     or exists (select 1 from unnest(array['sys', 'stage', 'finance', 'design']) o where coalesce(jsonb_typeof(doc->o), '') <> 'object') then
    raise exception 'the bundle setup is not valid' using errcode = '22023';
  end if;
  if not private.whole_between(doc->'tiers', 1, 5) then raise exception 'the number of tiers must be 1 to 5' using errcode = '22023'; end if;
  if not private.whole_between(doc->'days', 1, 365) then raise exception 'an estimate stays good for 1 to 365 days' using errcode = '22023'; end if;

  perform private.check_bundle_list(doc->'projects', 'projects',
    array['id', 'name', 'trade', 'price', 'amount', 'finding', 'base', 'counts', 'giveaway', 'on'], 40);
  for x in select * from jsonb_array_elements(doc->'projects') loop
    if coalesce(x->>'trade', '') not in ('hvac', 'air', 'plumbing', 'water', 'insulation', 'electrical')
       or coalesce(x->>'price', '') not in ('flat', 'size', 'sqft')
       or not coalesce(x->>'finding' = any (findings), false)
       or not private.num_between(x->'amount', 0, 1000000)
       or exists (select 1 from unnest(array['base', 'counts', 'giveaway', 'on']) b where jsonb_typeof(x->b) <> 'boolean') then
      raise exception 'project %: not valid', x->>'name' using errcode = '22023';
    end if;
  end loop;

  perform private.check_bundle_list(doc->'bonuses', 'bonuses',
    array['id', 'name', 'type', 'value', 'tier', 'group', 'finding', 'per', 'project', 'on'], 40);
  for x in select * from jsonb_array_elements(doc->'bonuses') loop
    if coalesce(x->>'type', '') not in ('service', 'product', 'warranty')
       or not private.num_between(x->'value', 0, 1000000)
       or not private.whole_between(x->'tier', 1, (doc->>'tiers')::int)
       or not coalesce(x->>'group' in ('', 'A', 'B', 'C'), false)
       or not coalesce(x->>'finding' = any (findings), false)
       or coalesce(x->>'per', '') not in ('once', 'system')
       or jsonb_typeof(x->'project') <> 'string' or x->>'project' !~ '^[a-z0-9_]{0,30}$'
       or jsonb_typeof(x->'on') <> 'boolean' then
      raise exception 'bonus %: not valid', x->>'name' using errcode = '22023';
    end if;
  end loop;

  perform private.check_bundle_list(doc->'rebates', 'rebates', array['id', 'name', 'amount', 'how'], 20);
  for x in select * from jsonb_array_elements(doc->'rebates') loop
    if not private.num_between(x->'amount', 0, 1000000) or coalesce(x->>'how', '') not in ('before', 'check') then
      raise exception 'rebate %: not valid', x->>'name' using errcode = '22023';
    end if;
  end loop;

  if (select count(*) from jsonb_object_keys(doc->'sys')) > 20 then raise exception 'too many system sizes' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(doc->'sys') loop
    if k !~ '^([1-9]|10)([.][0-9]{1,2})?$' or not private.num_between(doc->'sys'->k, 0, 1000000) then
      raise exception 'the price for a system size is not valid' using errcode = '22023';
    end if;
  end loop;
  if (doc->'stage') - array['single', 'twoStage', 'variable'] <> '{}'::jsonb
     or exists (select 1 from unnest(array['single', 'twoStage', 'variable']) s where not private.num_between(coalesce(doc->'stage'->s, 'null'), 0.1, 10)) then
    raise exception 'the stage multipliers are not valid' using errcode = '22023';
  end if;
  x := doc->'finance';
  if x - array['months', 'apr', 'label'] <> '{}'::jsonb or not x ?& array['months', 'apr', 'label']
     or not private.whole_between(x->'months', 1, 600) or not private.num_between(x->'apr', 0, 100) or not private.text_between(x->'label', 1, 80) then
    raise exception 'the payment terms are not valid' using errcode = '22023';
  end if;
  if (doc->'design') - array['outdoor', 'indoor', 'attic', 'ductAttic', 'ductOther'] <> '{}'::jsonb
     or exists (select 1 from unnest(array['outdoor', 'indoor', 'attic', 'ductAttic', 'ductOther']) s
                where not private.num_between(coalesce(doc->'design'->s, 'null'), 0, 200)) then
    raise exception 'the heat load conditions are not valid' using errcode = '22023';
  end if;
end $$;

-- ---------- level 1: platform defaults ----------
alter table public.platform_defaults drop constraint if exists platform_defaults_key_check;
alter table public.platform_defaults add constraint platform_defaults_key_check
  check (key in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases', 'turnover_rules', 'bundle_setup'));

-- as in migration 032, plus bundle_setup
create or replace function public.set_platform_default(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_value; x jsonb;
begin
  if not private.is_platform_admin() then raise exception 'platform admins only' using errcode = '42501'; end if;
  if p_key is null or p_key not in ('hh_catalog', 'ai_principles', 'ai_avoid_phrases', 'turnover_rules', 'bundle_setup') then raise exception 'unknown setting' using errcode = '22023'; end if;
  if v is not null and jsonb_typeof(v) = 'null' then v := null; end if;
  if p_key = 'hh_catalog' then
    perform private.check_hh_catalog(v);
    if v is not null then v := v || jsonb_build_object('updated_at', now()); end if;
  elsif p_key = 'turnover_rules' then
    perform private.check_turnover_rules(v);
  elsif p_key = 'bundle_setup' then
    perform private.check_bundle_setup(v);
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

-- ---------- level 2: the company's own setup ----------
alter table public.tenants add column if not exists bundle_setup jsonb;
comment on column public.tenants.bundle_setup is 'Company projects, prices, free bonuses, rebates and estimate terms (Admin > Bundles and bonuses). Null = follow the platform default.';

create or replace function public.set_bundle_setup(p_setup jsonb) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare v jsonb := p_setup;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then raise exception 'managers and admins only' using errcode = '42501'; end if;
  if jsonb_typeof(v) = 'null' then v := null; end if;
  perform private.check_bundle_setup(v);
  update tenants set bundle_setup = v where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.bundle_setup_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'reset', v is null, 'setup', v));
  return v;
end $$;
revoke all on function public.set_bundle_setup(jsonb) from public, anon;
grant execute on function public.set_bundle_setup(jsonb) to authenticated;

create or replace function private.guard_bundle_setup() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.bundle_setup is distinct from old.bundle_setup and not private.is_server() then
    raise exception 'use set_bundle_setup to change the bundles and bonuses' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_bundle_setup on public.tenants;
create trigger guard_bundle_setup before update on public.tenants for each row execute function private.guard_bundle_setup();

-- What the phones and the console load: the caller's own company's setup and the platform's.
create or replace function public.bundle_setup() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'company', (select bundle_setup from tenants where id = private.my_tenant()),
    'platform', (select value from platform_defaults where key = 'bundle_setup'))
  where auth.uid() is not null
$$;
revoke all on function public.bundle_setup() from public, anon;
grant execute on function public.bundle_setup() to authenticated;
