-- Whole-Home Coach: the whole-home health scorecard and the home plan (0.52.0). Safe to run twice.
-- 1. home_scorecards: one row for each visit where the homeowner said yes to the health check. The newest row for a home
--    is its scorecard; the older ones stay. Customer data: inside the company, never in the learning store.
-- 2. The next visit: find a home the company has been to, and open its last scorecard. Anyone active in the company may,
--    because the next person in the home is often not the one who was there last (as with earlier_words, migration 021).
-- 3. One photo for each area, in the private "media" bucket under the visit it was taken on.
-- 4. The company's phone number, for the PDF.

-- ---------- 1. the scorecards ----------
create table if not exists public.home_scorecards (
  interaction_id uuid primary key references public.interactions(id) on delete cascade,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  customer_id    uuid references public.customers(id) on delete cascade,
  customer_ref   text,
  doc            jsonb not null,
  photos         text[] not null default '{}',   -- the photos in doc, worked out here
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists home_scorecards_home on public.home_scorecards (tenant_id, customer_ref, created_at desc);
create index if not exists home_scorecards_customer on public.home_scorecards (customer_id);
create index if not exists home_scorecards_photos on public.home_scorecards using gin (photos);
comment on table public.home_scorecards is 'The scorecard and home plan of each visit (docs/DATA_PRIVACY.md). Customer data: never in the learning store.';

create or replace function private.check_scorecard(doc jsonb, tenant uuid) returns void
language plpgsql immutable set search_path = public, private as $$
declare x jsonb;
begin
  if doc is null or jsonb_typeof(doc) <> 'object' or octet_length(doc::text) > 60000
     or doc - array['v', 'at', 'by', 'why', 'words', 'did', 'next', 'units', 'areas', 'plan'] <> '{}'::jsonb then
    raise exception 'the scorecard is not valid' using errcode = '22023';
  end if;
  -- no prices, ever: they belong on the estimate
  if doc::text ~ '\$\s*[0-9]' then raise exception 'no prices on the scorecard' using errcode = '22023'; end if;
  if jsonb_typeof(doc->'areas') is distinct from 'array' or jsonb_array_length(doc->'areas') not between 1 and 40
     or jsonb_typeof(doc->'plan') is distinct from 'array' or jsonb_array_length(doc->'plan') > 40 then
    raise exception 'the scorecard is not valid' using errcode = '22023';
  end if;
  for x in select * from jsonb_array_elements(doc->'areas') loop
    if jsonb_typeof(x) <> 'object' or coalesce(x->>'k', '') !~ '^[a-z]{2,10}(:[0-9]{1,2})?$'
       or coalesce(x->>'l', '') !~ '^[0-3]$'
       -- a photo is always one of this company's own
       or (x ? 'photo' and coalesce(x->>'photo', '') !~ ('^' || tenant::text || '/[0-9a-f-]{36}/scorecard-[a-z0-9-]{1,60}\.jpg$')) then
      raise exception 'an area on the scorecard is not valid' using errcode = '22023';
    end if;
  end loop;
end $$;

-- Whose it is comes from the visit, never from the phone.
create or replace function private.fill_scorecard() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare i public.interactions;
begin
  select * into i from interactions where id = new.interaction_id;
  if i.id is null then raise exception 'the visit is not there yet' using errcode = '23503'; end if;
  new.tenant_id := i.tenant_id;
  new.customer_ref := i.customer_ref;
  new.customer_id := coalesce(i.customer_id, (select id from customers where tenant_id = i.tenant_id and external_ref = i.customer_ref));
  perform private.check_scorecard(new.doc, i.tenant_id);
  new.photos := coalesce((select array_agg(distinct a->>'photo') from jsonb_array_elements(new.doc->'areas') a where a ? 'photo'), '{}');
  new.created_at := case when tg_op = 'UPDATE' then old.created_at else now() end;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists fill on public.home_scorecards;
create trigger fill before insert or update on public.home_scorecards for each row execute function private.fill_scorecard();

alter table public.home_scorecards enable row level security;
drop policy if exists read on public.home_scorecards;
drop policy if exists own_insert on public.home_scorecards;
drop policy if exists own_update on public.home_scorecards;
create policy read on public.home_scorecards for select to authenticated using (private.can_see_interaction(interaction_id));
create policy own_insert on public.home_scorecards for insert to authenticated with check (private.owns_interaction(interaction_id));
create policy own_update on public.home_scorecards for update to authenticated
  using (private.owns_interaction(interaction_id)) with check (private.owns_interaction(interaction_id));

-- ---------- 2. the next visit ----------
-- Homes with a scorecard: the same last name, city and state, or one of these job numbers. At most five, newest first.
create or replace function public.find_homes(p_last text, p_city text, p_state text, p_jobs text[] default '{}') returns jsonb
language sql stable security definer set search_path = public, private as $$
  with homes as (
    select distinct on (s.customer_ref) s.customer_ref as ref, c.name, c.city, i.external_job_id as job,
           s.doc->>'why' as why, s.created_at as at, split_part(m.full_name, ' ', 1) as by
      from home_scorecards s
      join interactions i on i.id = s.interaction_id
      left join customers c on c.id = s.customer_id
      left join members m on m.id = i.member_id
     where private.my_tenant() is not null and s.tenant_id = private.my_tenant() and coalesce(s.customer_ref, '') <> ''
       and ((btrim(coalesce(p_last, '')) <> '' and btrim(coalesce(p_city, '')) <> ''
             and lower(btrim(c.name)) = lower(btrim(p_last)) and lower(btrim(c.city)) = lower(btrim(p_city))
             and upper(coalesce(c.state, '')) = upper(coalesce(p_state, '')))
         or s.customer_ref in (select v.customer_ref from interactions v
                                where v.tenant_id = private.my_tenant() and v.external_job_id = any (coalesce(p_jobs, '{}'))))
     order by s.customer_ref, s.created_at desc)
  select coalesce(jsonb_agg(to_jsonb(h) order by h.at desc), '[]'::jsonb) from (select * from homes order by at desc limit 5) h
$$;
revoke all on function public.find_homes(text, text, text, text[]) from public, anon;
grant execute on function public.find_homes(text, text, text, text[]) to authenticated;

-- The last scorecard of one home, not counting the visit that asks.
create or replace function public.last_scorecard(p_customer_ref text, p_exclude uuid default null) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object('doc', s.doc, 'at', s.created_at)
    from home_scorecards s
   where private.my_tenant() is not null and s.tenant_id = private.my_tenant()
     and coalesce(p_customer_ref, '') <> '' and s.customer_ref = p_customer_ref
     and (p_exclude is null or s.interaction_id <> p_exclude)
   order by s.created_at desc
   limit 1
$$;
revoke all on function public.last_scorecard(text, uuid) from public, anon;
grant execute on function public.last_scorecard(text, uuid) to authenticated;

-- ---------- 3. the photos ----------
-- A photo opens for anyone in the company once it is on one of the company's scorecards.
create or replace function private.on_scorecard(p_path text) returns boolean
language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from home_scorecards where tenant_id = private.my_tenant() and photos @> array[p_path])
$$;
grant execute on function private.on_scorecard(text) to authenticated;
do $$ begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "read photos on scorecards" on storage.objects';
    execute $p$create policy "read photos on scorecards" on storage.objects for select to authenticated
      using (bucket_id = 'media' and (storage.foldername(name))[1] = private.my_tenant()::text and private.on_scorecard(name))$p$;
  end if;
end $$;

-- A photo is deleted when no scorecard shows it anymore: a scorecard, a visit or a customer was deleted, or another photo
-- was picked. The database can't delete files, so it lists them here and the recording function's daily "purge" does.
create table if not exists private.photos_to_delete (path text primary key, at timestamptz not null default now());
create or replace function private.drop_scorecard_photos() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into photos_to_delete (path)
    select p from unnest(old.photos) p where tg_op = 'DELETE' or not (p = any (new.photos)) on conflict do nothing;
  return null;
end $$;
drop trigger if exists drop_photos on public.home_scorecards;
create trigger drop_photos after update or delete on public.home_scorecards for each row execute function private.drop_scorecard_photos();

-- For the purge: what can go now. A path a newer scorecard still shows is taken off the list.
create or replace function public.unused_photos() returns setof text
language plpgsql security definer set search_path = public, private as $$
begin
  delete from photos_to_delete d where exists (select 1 from home_scorecards s where s.photos @> array[d.path]);
  return query select path from photos_to_delete order by at limit 500;
end $$;
create or replace function public.photos_deleted(p_paths text[]) returns void
language sql security definer set search_path = public, private as $$
  delete from photos_to_delete where path = any (p_paths)
$$;
revoke all on function public.unused_photos() from public, anon, authenticated;
revoke all on function public.photos_deleted(text[]) from public, anon, authenticated;
grant execute on function public.unused_photos() to service_role;
grant execute on function public.photos_deleted(text[]) to service_role;

-- ---------- 4. company details (as in migration 035, plus the phone number) ----------
create or replace function private.company_text_max(k text) returns int
language sql immutable as $$
  select case k
    when 'company_name' then 120 when 'typical_appointment_length' then 60
    when 'company_story_facts' then 800 when 'company_story_effect' then 600 when 'company_promise' then 600
    when 'price_range_low' then 20 when 'price_range_typical' then 20 when 'price_range_high' then 20
    when 'office_call_label' then 60 when 'health_check_time' then 60
    when 'company_phone' then 30 end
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
                 'health_check_time','company_phone','trades_offered','table_close_pct','table_close_approver','updated_at') then
      raise exception 'not a company detail: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  -- the text details
  for k in select unnest(array['company_name','typical_appointment_length','company_story_facts','company_story_effect',
                               'company_promise','price_range_low','price_range_typical','price_range_high','office_call_label',
                               'health_check_time','company_phone']) loop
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
     'trades_offered','health_check_time','company_phone') then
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
