-- 0.52.0: the whole-home health scorecard. Who can save, find and open one, that it never has a price, that its photos
-- stay in the company and are deleted with the customer, and that nothing reaches the learning store.
-- Run after visit_template_test.sql (uses its people). Fails loudly on a leak.
\set ON_ERROR_STOP 1
-- the parts of Supabase Storage the photo rule needs, so it is tested here too
create schema if not exists storage;
create table if not exists storage.objects (id bigserial primary key, bucket_id text, name text);
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select on storage.objects to authenticated;
\ir ../supabase/migrations/20261229000036_home_scorecards.sql

insert into customers (id, tenant_id, external_ref, name, city, state) values
  ('5c000000-0000-4000-8000-0000000000c1', '11111111-0000-0000-0000-000000000001', 'job:7001', 'Rivera', 'Mesa', 'AZ'),
  ('5c000000-0000-4000-8000-0000000000c2', '22222222-0000-0000-0000-000000000002', 'job:7001', 'Rivera', 'Mesa', 'AZ');
create function pg_temp.sc(l int, photo text) returns jsonb language sql as $$
  select jsonb_build_object('v', 1, 'why', 'Duct cleaning', 'words', 'zebra dust everywhere', 'areas',
    jsonb_build_array(jsonb_build_object('k', 'air:0', 'm', 'air', 'l', l, 'text', 'One duct has come loose.') ||
      case when photo is null then '{}' else jsonb_build_object('photo', photo) end),
    'plan', '[{"k":"air:0","col":"now"}]'::jsonb) $$;
create function pg_temp.path(visit text, n text) returns text language sql as $$
  select '11111111-0000-0000-0000-000000000001/5c000000-0000-4000-8000-00000000000' || visit || '/scorecard-' || n || '.jpg' $$;
insert into storage.objects (bucket_id, name) values ('media', pg_temp.path('1', 'air')), ('media', pg_temp.path('1', 'other'));
create function pg_temp.as_user(n text) returns void language sql as $$ select set_config('request.jwt.sub', '00000000-0000-0000-0000-000000000f7' || n, false) $$;

set role authenticated;
-- ---------- saving ----------
do $$ declare bad jsonb; p text := pg_temp.path('1', 'air'); begin
  perform pg_temp.as_user('5'); -- a technician
  insert into interactions (id, client_ref, track, started_at, customer_ref, external_job_id, field_data) values
    ('5c000000-0000-4000-8000-000000000001', 'sc-1', 'tech', now() - interval '2 days', 'job:7001', '7001', '{}'),
    ('5c000000-0000-4000-8000-000000000003', 'sc-3', 'tech', now() - interval '1 day', 'job:7003', '7003', '{}');
  -- the company and the home come from the visit, whatever the phone says
  insert into home_scorecards (interaction_id, tenant_id, customer_ref, doc)
    values ('5c000000-0000-4000-8000-000000000001', '22222222-0000-0000-0000-000000000002', 'job:9999', pg_temp.sc(3, p));
  if not exists (select 1 from home_scorecards where interaction_id = '5c000000-0000-4000-8000-000000000001' and tenant_id = '11111111-0000-0000-0000-000000000001'
      and customer_ref = 'job:7001' and customer_id = '5c000000-0000-4000-8000-0000000000c1' and photos = array[p]) then raise exception 'the scorecard was filed wrong'; end if;
  foreach bad in array array['{}'::jsonb, '[]', pg_temp.sc(4, null), pg_temp.sc(1, null) || '{"areas":[]}', pg_temp.sc(1, null) || '{"price":1}',
      pg_temp.sc(1, null) || '{"did":"New system for $9,000"}', pg_temp.sc(1, null) || '{"next":"$ 85 visit"}',
      pg_temp.sc(1, '22222222-0000-0000-0000-000000000002/5c000000-0000-4000-8000-000000000001/scorecard-air.jpg'),
      pg_temp.sc(1, '11111111-0000-0000-0000-000000000001/../x.jpg')] loop
    begin insert into home_scorecards (interaction_id, doc) values ('5c000000-0000-4000-8000-000000000003', bad); raise exception 'BAD SCORECARD SAVED: %', bad;
    exception when invalid_parameter_value then null; end;
  end loop;
  -- nobody writes on someone else's visit
  perform pg_temp.as_user('6');
  begin insert into home_scorecards (interaction_id, doc) values ('5c000000-0000-4000-8000-000000000003', pg_temp.sc(0, null)); raise exception 'LEAK: saved on another visit';
  exception when insufficient_privilege then null; end;
  update home_scorecards set doc = pg_temp.sc(0, null) where interaction_id = '5c000000-0000-4000-8000-000000000001';
  if found then raise exception 'LEAK: changed another person''s scorecard'; end if;
end $$;

-- ---------- the next visit: someone else in the company, who can't open the visit itself ----------
do $$ declare r jsonb; begin
  perform pg_temp.as_user('6');
  if exists (select 1 from interactions where id = '5c000000-0000-4000-8000-000000000001') or exists (select 1 from home_scorecards) then
    raise exception 'setup: this salesperson should not see the visit'; end if;
  r := public.find_homes(' rivera', 'MESA ', 'az');
  if jsonb_array_length(r) <> 1 or r->0->>'ref' <> 'job:7001' or r->0->>'why' <> 'Duct cleaning' or r->0->>'job' <> '7001' or r->0->>'by' <> 'Visit' then raise exception 'the home was not found: %', r; end if;
  if r::text like '%zebra%' then raise exception 'LEAK: their words show before the home is confirmed'; end if;
  if public.find_homes('', '', 'AZ', array['7001'])->0->>'ref' <> 'job:7001' then raise exception 'not found by job number'; end if;
  if public.find_homes('Rivera', '', 'AZ') <> '[]' or public.find_homes('Rivera', 'Mesa', 'NV') <> '[]' or public.find_homes('Riv', 'Mesa', 'AZ') <> '[]'
     or public.find_homes(null, null, null, null) <> '[]' then raise exception 'a home was found on too little'; end if;
  r := public.last_scorecard('job:7001');
  if r->'doc'->'areas'->0->>'l' <> '3' or r->>'at' is null then raise exception 'the last scorecard did not open: %', r; end if;
  if public.last_scorecard('job:7001', '5c000000-0000-4000-8000-000000000001') is not null or public.last_scorecard('') is not null then raise exception 'opened the wrong one'; end if;
  -- the photo on it opens; one that isn't on a scorecard doesn't
  if (select array_agg(name) from storage.objects) is distinct from array[pg_temp.path('1', 'air')] then raise exception 'the photo rule is wrong: %', (select array_agg(name) from storage.objects); end if;
  -- the second visit to the home: the newest opens, the first one is still there
  insert into interactions (id, client_ref, track, started_at, customer_ref, external_job_id) values ('5c000000-0000-4000-8000-000000000002', 'sc-2', 'sales', now(), 'job:7001', '7010');
  insert into home_scorecards (interaction_id, doc) values ('5c000000-0000-4000-8000-000000000002', pg_temp.sc(0, pg_temp.path('1', 'air')));
end $$;
reset role;
update home_scorecards set created_at = now() where interaction_id = '5c000000-0000-4000-8000-000000000001';
alter table home_scorecards disable trigger fill;
update home_scorecards set created_at = now() - interval '2 days' where interaction_id = '5c000000-0000-4000-8000-000000000001';
alter table home_scorecards enable trigger fill;
set role authenticated;
do $$ begin
  perform pg_temp.as_user('5');
  if public.last_scorecard('job:7001')->'doc'->'areas'->0->>'l' <> '0' then raise exception 'the newest scorecard did not open'; end if;
  if public.last_scorecard('job:7001', '5c000000-0000-4000-8000-000000000002')->'doc'->'areas'->0->>'l' <> '3' then raise exception 'the older one was lost'; end if;
  if jsonb_array_length(public.find_homes('Rivera', 'Mesa', 'AZ')) <> 1 then raise exception 'one home shows twice'; end if;
end $$;

-- ---------- another company, and someone on no team ----------
do $$ declare u text; begin
  foreach u in array array['4', '9'] loop
    perform pg_temp.as_user(u);
    if public.find_homes('Rivera', 'Mesa', 'AZ', array['7001']) <> '[]' or public.last_scorecard('job:7001') is not null
       or exists (select 1 from home_scorecards) or exists (select 1 from storage.objects) then raise exception 'LEAK: % sees a scorecard', u; end if;
  end loop;
  begin perform public.unused_photos(); raise exception 'LEAK: a person can list photos to delete'; exception when insufficient_privilege then null; end;
  begin perform public.photos_deleted('{}'); raise exception 'LEAK: a person can clear the list'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.sub', '', false);

-- ---------- never in the learning store ----------
do $$ declare t text; n int; begin
  update tenants set ai_tenant_coach = true where id = '11111111-0000-0000-0000-000000000001';
  update interactions set status = 'completed' where id = '5c000000-0000-4000-8000-000000000001';
  perform learning.export_interaction('5c000000-0000-4000-8000-000000000001');
  for t in select table_name from information_schema.tables where table_schema = 'learning' and table_type = 'BASE TABLE' loop
    execute format('select count(*) from learning.%I x where x::text ilike ''%%zebra%%'' or x::text like ''%%come loose%%'' or x::text like ''%%scorecard-%%''', t) into n;
    if n > 0 then raise exception 'LEAK: a scorecard is in learning.%', t; end if;
  end loop;
end $$;

-- ---------- deleting ----------
do $$ begin
  delete from interactions where id = '5c000000-0000-4000-8000-000000000001';
  if exists (select 1 from unused_photos()) then raise exception 'a photo the newer scorecard still shows would be deleted'; end if;
  delete from customers where id = '5c000000-0000-4000-8000-0000000000c1';
  if exists (select 1 from home_scorecards where customer_ref = 'job:7001') then raise exception 'the scorecard outlived the customer'; end if;
  if (select array_agg(x) from unused_photos() x) is distinct from array[pg_temp.path('1', 'air')] then raise exception 'the photo was left behind'; end if;
  perform photos_deleted(array[pg_temp.path('1', 'air')]);
  if exists (select 1 from unused_photos()) then raise exception 'the list was not cleared'; end if;
end $$;
-- the phone number for the PDF
select set_config('request.jwt.sub', '00000000-0000-0000-0000-000000000f73', false);
do $$ begin
  if public.set_company_profile('{"company_name":"Demo","company_phone":" (555) 010-0100 "}')->>'company_phone' <> '(555) 010-0100' then raise exception 'the phone number was not saved'; end if;
  begin perform public.set_company_profile(jsonb_build_object('company_phone', repeat('5', 31))); raise exception 'a long phone number was saved'; exception when invalid_parameter_value then null; end;
end $$;
drop policy if exists "read photos on scorecards" on storage.objects;
drop table storage.objects;
select 'ALL HOME SCORECARD TESTS PASSED';
