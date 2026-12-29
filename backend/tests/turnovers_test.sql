-- 0.53.0: turnovers and measures. Who can send, see and change a turnover, that a late copy from a phone never undoes
-- the office, that the second visit moves it along, that each measure counts right, and that nothing leaks.
-- Run after home_scorecards_test.sql (uses its people). Fails loudly on a leak.
\set ON_ERROR_STOP 1
\ir ../supabase/migrations/20261229000037_turnovers.sql
-- a water salesperson, and a tech and a leader in another pod
insert into teams (id, tenant_id, name) values ('7e000000-0000-4000-8000-0000000000b2', '11111111-0000-0000-0000-000000000001', 'Turnover pod');
insert into members (id, tenant_id, team_id, email, full_name, role) values
  ('7e000000-0000-4000-8000-000000000001', '11111111-0000-0000-0000-000000000001', '7e000000-0000-4000-8000-0000000000b2', 'turn.water@x.com', 'Priya Water', 'sales'),
  ('7e000000-0000-4000-8000-000000000002', '11111111-0000-0000-0000-000000000001', '7e000000-0000-4000-8000-0000000000b2', 'turn.lead@x.com', 'Other Lead', 'lead'),
  ('7e000000-0000-4000-8000-000000000003', '11111111-0000-0000-0000-000000000001', '7e000000-0000-4000-8000-0000000000b2', 'turn.elec@x.com', 'Alex Volt', 'tech');
update members set sell_trades = array['hvac', 'water'] where id = '7e000000-0000-4000-8000-000000000001';
update members set trade = 'electrical' where id = '7e000000-0000-4000-8000-000000000003';
update members set sell_trades = array['insulation'] where id = '99999999-0000-0000-0000-000000000016';
insert into auth.users values ('00000000-0000-0000-0000-000000000f81', 'turn.water@x.com'), ('00000000-0000-0000-0000-000000000f82', 'turn.lead@x.com'),
  ('00000000-0000-0000-0000-000000000f83', 'turn.elec@x.com');
create function pg_temp.as_u(n text) returns void language sql as $$ select set_config('request.jwt.sub', '00000000-0000-0000-0000-000000000f' || n, false) $$;
insert into customers (tenant_id, external_ref, name, city, state) values ('11111111-0000-0000-0000-000000000001', 'job:8001', 'Rivera', 'Mesa', 'AZ');

set role authenticated;
-- ---------- one true thing ----------
do $$ declare u text; begin
  foreach u in array array['71', '72', '75', '74'] loop
    perform pg_temp.as_u(u);
    begin perform public.set_member_vouch('7e000000-0000-4000-8000-000000000001', 'x'); raise exception 'LEAK: % set it', u; exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.as_u('72');
  begin update members set vouch = 'x' where id = '99999999-0000-0000-0000-000000000011'; if found then raise exception 'LEAK: a pod leader set it directly'; end if; exception when insufficient_privilege then null; end;
  perform pg_temp.as_u('73');
  if public.set_member_vouch('7e000000-0000-4000-8000-000000000001', ' Tested water here for 12 years. ') <> 'Tested water here for 12 years.' then raise exception 'saved wrong'; end if;
  begin perform public.set_member_vouch('7e000000-0000-4000-8000-000000000001', repeat('x', 161)); raise exception 'too long was saved'; exception when invalid_parameter_value then null; end;
end $$;

-- ---------- sending ----------
do $$ declare bad jsonb; r jsonb; begin
  perform pg_temp.as_u('75');
  if not public.turnover_people() @> '[{"name":"Priya Water","vouch":"Tested water here for 12 years."}]' or public.turnover_people()::text like '%Visit Tech%'
     or public.turnover_people()::text like '%Other Manager%' then raise exception 'the wrong people: %', public.turnover_people(); end if;
  insert into interactions (id, client_ref, track, started_at, customer_ref, external_job_id, field_data) values
    ('7e000000-0000-4000-8000-0000000000a1', 'to-1', 'tech', now() - interval '1 hour', 'job:8001', '8001', '{"person":{"role":"tech","trade":"hvac"},"data":{"v_lead":"tuneup","v_health":"Yes, go ahead","v_checked":"done","v_why_turn":["asked"]}}');
  -- the company, the sender and the state come from the visit, whatever the phone says
  insert into turnovers (id, tenant_id, interaction_id, from_member, to_member, kind, trade, day, part, set_at, status, confirmed_at, doc) values
    ('7e000000-0000-4000-8000-0000000000f1', '22222222-0000-0000-0000-000000000002', '7e000000-0000-4000-8000-0000000000a1', '99999999-0000-0000-0000-000000000011',
     '7e000000-0000-4000-8000-000000000001', 'sale', 'hvac', current_date + 5, 'morning', now(), 'calendar', now(), '{"why":"Tune-up","words":"The giraffe bedroom is an oven"}');
  if not exists (select 1 from turnovers where id = '7e000000-0000-4000-8000-0000000000f1' and tenant_id = '11111111-0000-0000-0000-000000000001' and status = 'waiting'
     and from_member = '99999999-0000-0000-0000-000000000015' and confirmed_at is null and to_member = '7e000000-0000-4000-8000-000000000001' and customer_ref = 'job:8001') then raise exception 'filed wrong'; end if;
  -- someone who isn't approved, from another company, or the sender: a leader picks
  insert into turnovers (id, tenant_id, interaction_id, from_member, to_member, kind, trade) values
    ('7e000000-0000-4000-8000-0000000000f2', '11111111-0000-0000-0000-000000000001', '7e000000-0000-4000-8000-0000000000a1', '99999999-0000-0000-0000-000000000015', '99999999-0000-0000-0000-000000000016', 'test', 'water');
  if (select to_member from turnovers where id = '7e000000-0000-4000-8000-0000000000f2') is not null then raise exception 'sent to someone not approved for water'; end if;
  foreach bad in array array['[]'::jsonb, '{"extra":1}', jsonb_build_object('words', repeat('x', 100001))] loop
    begin update turnovers set doc = bad where id = '7e000000-0000-4000-8000-0000000000f2'; raise exception 'BAD TURNOVER SAVED'; exception when invalid_parameter_value then null; end;
  end loop;
  perform pg_temp.as_u('76');
  begin insert into turnovers (id, tenant_id, interaction_id, from_member, kind, trade) values (gen_random_uuid(), '11111111-0000-0000-0000-000000000001', '7e000000-0000-4000-8000-0000000000a1', '99999999-0000-0000-0000-000000000016', 'sale', 'hvac');
    raise exception 'LEAK: sent from someone else''s visit'; exception when insufficient_privilege or foreign_key_violation then null; end;
end $$;

-- ---------- no replacement prices for a technician ----------
do $$ declare id3 uuid := '7e000000-0000-4000-8000-0000000000f3'; begin
  perform pg_temp.as_u('75');
  insert into turnovers (id, tenant_id, interaction_id, from_member, to_member, kind, trade, doc) values (id3, '11111111-0000-0000-0000-000000000001',
    '7e000000-0000-4000-8000-0000000000a1', '99999999-0000-0000-0000-000000000015', '7e000000-0000-4000-8000-000000000003', 'repair', 'electrical', '{"why":"x","bundle":{"total":21000}}');
  update turnovers set doc = '{"why":"y","bundle":{"total":21000}}' where id = id3;
  perform pg_temp.as_u('83');
  if public.open_turnover(id3)->'doc' ? 'bundle' then raise exception 'LEAK: an electrician got the bundle and its prices'; end if;
end $$;
reset role;
delete from turnovers where id = '7e000000-0000-4000-8000-0000000000f3';
set role authenticated;

-- ---------- who sees it ----------
do $$ declare u text; r jsonb; begin
  -- a colleague, another company, nobody
  foreach u in array array['71', '76', '83', '74', '99'] loop
    perform pg_temp.as_u(u);
    if exists (select 1 from turnovers) or public.open_turnover('7e000000-0000-4000-8000-0000000000f1') is not null or public.my_turnovers()::text like '%giraffe%' then raise exception 'LEAK: % sees a turnover', u; end if;
    begin perform public.set_turnover('7e000000-0000-4000-8000-0000000000f1', 'cancel'); raise exception 'LEAK: % changed it', u; exception when insufficient_privilege then null; end;
  end loop;
  foreach u in array array['71', '75', '81', '99'] loop
    perform pg_temp.as_u(u);
    begin perform public.list_turnovers(); raise exception 'LEAK: % opened the console list', u; exception when insufficient_privilege then null; end;
    begin perform public.visit_measures(); raise exception 'LEAK: % opened the measures', u; exception when insufficient_privilege then null; end;
    begin perform public.add_feedback('review', current_date, null, 'x', true); raise exception 'LEAK: % added a review', u; exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.as_u('81'); -- the next person: the whole handoff, though the visit itself stays closed to them
  if exists (select 1 from interactions where id = '7e000000-0000-4000-8000-0000000000a1') then raise exception 'setup: they should not see the visit'; end if;
  r := public.my_turnovers()->'in';
  if jsonb_array_length(r) <> 1 or r->0->>'name' <> 'Rivera' or r->0->>'job' <> '8001' or r->0->>'from' <> 'Visit' then raise exception 'the next person''s list: %', r; end if;
  if public.open_turnover('7e000000-0000-4000-8000-0000000000f1') #>> '{doc,words}' <> 'The giraffe bedroom is an oven' then raise exception 'the handoff did not open'; end if;
  update turnovers set doc = '{}' where id = '7e000000-0000-4000-8000-0000000000f1'; if found then raise exception 'LEAK: the next person changed the handoff'; end if;
  -- the leader of either pod, and a manager
  perform pg_temp.as_u('82');
  if jsonb_array_length(public.list_turnovers()->'list') <> 1 then raise exception 'the other pod''s leader sees %', public.list_turnovers(); end if;
  perform pg_temp.as_u('72');
  if jsonb_array_length(public.list_turnovers()->'list') <> 2 then raise exception 'the sender''s leader sees %', public.list_turnovers(); end if;
  perform pg_temp.as_u('74');
  if public.list_turnovers()->'list' <> '[]' then raise exception 'LEAK: another company sees them'; end if;
end $$;

-- ---------- the office, and a late copy from the phone ----------
do $$ declare r jsonb; id1 uuid := '7e000000-0000-4000-8000-0000000000f1'; id2 uuid := '7e000000-0000-4000-8000-0000000000f2'; begin
  perform pg_temp.as_u('73');
  begin perform public.set_turnover(id2, 'calendar'); raise exception 'confirmed with nobody picked'; exception when invalid_parameter_value then null; end;
  begin perform public.set_turnover(id2, 'change', '99999999-0000-0000-0000-000000000016', current_date + 2, 'morning'); raise exception 'someone not approved for water was picked'; exception when invalid_parameter_value then null; end;
  begin perform public.set_turnover(id2, 'nonsense'); raise exception 'nonsense went through'; exception when invalid_parameter_value then null; end;
  r := public.set_turnover(id2, 'change', '7e000000-0000-4000-8000-000000000001', current_date + 2, 'evening');
  if r->>'to' <> 'Priya' or r->>'status' <> 'waiting' then raise exception 'not changed: %', r; end if;
  if public.set_turnover(id1, 'change', '99999999-0000-0000-0000-000000000011', current_date + 6, 'afternoon')->>'to' is null then raise exception 'not changed'; end if;
  if public.set_turnover(id1, 'calendar')->>'status' <> 'calendar' then raise exception 'not confirmed'; end if;
  -- the phone sends its copy again, with more in it: the office's choice stays
  perform pg_temp.as_u('75');
  update turnovers set to_member = '7e000000-0000-4000-8000-000000000001', day = current_date + 5, part = 'morning', status = 'waiting', doc = '{"words":"The giraffe bedroom","promised":"Photos"}' where id = id1;
  if not exists (select 1 from turnovers where id = id1 and status = 'calendar' and day = current_date + 6 and to_member = '99999999-0000-0000-0000-000000000011' and doc->>'promised' = 'Photos') then raise exception 'an old copy undid the office'; end if;
  -- the sender changes the time with the homeowner: it needs confirming again
  update turnovers set to_member = '7e000000-0000-4000-8000-000000000001', day = current_date + 5, part = 'morning', rev = 2, status = 'waiting', set_at = now() where id = id1;
  if not exists (select 1 from turnovers where id = id1 and status = 'waiting' and day = current_date + 5 and confirmed_at is null) then raise exception 'the change was lost'; end if;
end $$;

-- ---------- the second visit ----------
do $$ declare id1 uuid := '7e000000-0000-4000-8000-0000000000f1'; begin
  perform pg_temp.as_u('83'); -- someone else can't move it along by naming it
  insert into interactions (id, client_ref, track, started_at, field_data) values ('7e000000-0000-4000-8000-0000000000a9', 'to-9', 'tech', now(), jsonb_build_object('turnover', jsonb_build_object('id', id1)));
  perform pg_temp.as_u('81');
  if (public.my_turnovers()->'in')::text like '%started%' then raise exception 'LEAK: someone else started it'; end if;
  insert into interactions (id, client_ref, track, started_at, customer_ref, field_data) values ('7e000000-0000-4000-8000-0000000000a2', 'to-2', 'sales', now(), 'job:8001',
    jsonb_build_object('turnover', jsonb_build_object('id', id1), 'data', '{"v_lead":"tuneup"}'::jsonb));
  if (select status from turnovers where id = id1) <> 'started' then raise exception 'not started'; end if;
  update interactions set status = 'completed', ended_at = now(), field_data = field_data || jsonb_build_object('turnover', jsonb_build_object('id', id1, 'result', '{"outcome":"Sold today","total":14200}'::jsonb)) where id = '7e000000-0000-4000-8000-0000000000a2';
  if not exists (select 1 from turnovers where id = id1 and status = 'done' and result->>'outcome' = 'Sold today') then raise exception 'not done'; end if;
  update interactions set status = 'completed', summary = 'later' where id = '7e000000-0000-4000-8000-0000000000a2';
  perform pg_temp.as_u('75');
  if not public.my_turnovers()->'out' @> '[{"status":"done","rev":2,"result":{"outcome":"Sold today"}}]' then raise exception 'the sender does not see how it went'; end if;
  if public.my_turnovers()::text like '%14200%' then raise exception 'LEAK: a technician sees what the replacement sold for'; end if;
  update turnovers set rev = 9, status = 'withdrawn' where id = id1;
  if (select status from turnovers where id = id1) <> 'done' then raise exception 'a finished turnover was taken back'; end if;
end $$;

-- ---------- the measures ----------
do $$ declare r jsonb; n int; begin
  perform pg_temp.as_u('75');
  update interactions set status = 'completed', ended_at = now() + interval '1 minute' where id = '7e000000-0000-4000-8000-0000000000a1';
  insert into home_scorecards (interaction_id, doc) values ('7e000000-0000-4000-8000-0000000000a1', '{"why":"Tune-up","areas":[{"k":"wh","l":2}],"plan":[{"k":"wh","c":"later"}]}');
  insert into interactions (id, client_ref, track, started_at, ended_at, status, external_job_id, field_data) values
    -- said no to the check; a repair over the limit was done the same day; it had a reason and no turnover
    ('7e000000-0000-4000-8000-0000000000a3', 'to-3', 'tech', now(), now(), 'completed', '8003', '{"person":{"trade":"plumbing"},"data":{"v_lead":"plumbing","v_health":"No, just what I called about","v_checked":"done","v_why_turn":["repair"],"v_over":{"total":3400}}}'),
    -- a yes, but areas were left; a next visit date without a plan
    ('7e000000-0000-4000-8000-0000000000a4', 'to-4', 'tech', now(), now(), 'completed', '8004', '{"person":{"trade":"plumbing"},"data":{"v_lead":"plumbing","v_health":"Yes, go ahead","f_next_date":"2027-06-01"}}'),
    -- not finished, another template, a practice visit, and one from long ago
    ('7e000000-0000-4000-8000-0000000000a5', 'to-5', 'tech', now(), null, 'in_progress', '8005', '{"data":{"v_lead":"tuneup","v_health":"Yes, go ahead"}}'),
    ('7e000000-0000-4000-8000-0000000000a6', 'to-6', 'tech', now(), now(), 'completed', '8006', '{"data":{"e_dm":"All here"}}'),
    ('7e000000-0000-4000-8000-0000000000a7', 'to-7', 'tech', now(), now(), 'completed', '8007', '{"data":{"v_lead":"tuneup","v_health":"Yes, go ahead","v_checked":"done"}}'),
    ('7e000000-0000-4000-8000-0000000000a8', 'to-8', 'tech', now() - interval '99 days', now() - interval '99 days', 'completed', '8008', '{"data":{"v_lead":"tuneup"}}');
  begin perform public.leave_out_visit('7e000000-0000-4000-8000-0000000000a7', true); raise exception 'LEAK: a tech left out their own visit'; exception when insufficient_privilege then null; end;
  begin insert into visits_left_out (interaction_id, tenant_id) values ('7e000000-0000-4000-8000-0000000000a7', '11111111-0000-0000-0000-000000000001'); raise exception 'LEAK: written directly'; exception when insufficient_privilege then null; end;
  perform pg_temp.as_u('82');
  begin perform public.leave_out_visit('7e000000-0000-4000-8000-0000000000a7', true); raise exception 'LEAK: another pod''s leader did'; exception when insufficient_privilege then null; end;
  perform pg_temp.as_u('72');
  perform public.leave_out_visit('7e000000-0000-4000-8000-0000000000a7', true);
  r := public.visit_measures(8, null);
  if r->'roles'->'hvac' <> '{"visits":1,"checked":1,"asked":1,"accepted":1,"turn":1,"timed":1,"plans":1,"dated":1}'
     or r->'roles'->'plumbing' <> '{"visits":2,"checked":0,"asked":2,"accepted":1,"turn":1,"timed":0,"plans":0,"dated":0}' then raise exception 'counted wrong: %', r; end if;
  if public.list_turnovers()->'over'->0->>'job' <> '8003' or (public.list_turnovers() #>> '{over,0,total}')::int <> 3400 then raise exception 'the repair over the limit does not show'; end if;
  perform public.leave_out_visit('7e000000-0000-4000-8000-0000000000a7', false);
  if (public.visit_measures(8, null) #>> '{roles,hvac,visits}')::int <> 2 then raise exception 'not counted again'; end if;
  -- a leader sees their pod; a manager sees the company, and the second visit is only in the later measures
  perform pg_temp.as_u('73');
  r := public.visit_measures(8, null);
  if (r #>> '{roles,sales,visits}')::int <> 0 then raise exception 'a visit from a turnover counted as a missed check: %', r; end if;
  if public.visit_measures(8, '7e000000-0000-4000-8000-0000000000b2')->'roles' ? 'hvac' then raise exception 'the pod filter did nothing'; end if;
  perform pg_temp.as_u('74');
  if public.visit_measures(8, null)->'roles' ? 'plumbing' then raise exception 'LEAK: another company''s visits are counted'; end if;
  begin perform public.visit_measures(8, '7e000000-0000-4000-8000-0000000000b2'); raise exception 'LEAK: another company''s pod'; exception when insufficient_privilege then null; end;
end $$;

-- ---------- reviews and complaints ----------
do $$ declare a uuid; b uuid; begin
  perform pg_temp.as_u('72');
  a := public.add_feedback('review', current_date, '99999999-0000-0000-0000-000000000015', 'It felt like a giraffe pitch', true);
  begin perform public.add_feedback('review', current_date, '7e000000-0000-4000-8000-000000000001', 'x', true); raise exception 'LEAK: about another pod'; exception when insufficient_privilege then null; end;
  begin perform public.add_feedback('review', current_date + 9, '99999999-0000-0000-0000-000000000015', 'x', true); raise exception 'a future date was saved'; exception when invalid_parameter_value then null; end;
  begin perform public.add_feedback('review', current_date, '99999999-0000-0000-0000-000000000015', ' ', true); raise exception 'an empty one was saved'; exception when invalid_parameter_value then null; end;
  perform pg_temp.as_u('73');
  b := public.add_feedback('complaint', current_date, null, 'Late', false);
  if public.visit_measures()->'feedback' <> '{"all":2,"pressure":1}' then raise exception 'counted wrong'; end if;
  perform pg_temp.as_u('82');
  if exists (select 1 from visit_feedback) then raise exception 'LEAK: another pod reads it'; end if;
  begin perform public.remove_feedback(a); raise exception 'LEAK: another pod removed it'; exception when insufficient_privilege then null; end;
  perform pg_temp.as_u('75');
  if exists (select 1 from visit_feedback) then raise exception 'LEAK: a tech reads reviews'; end if;
  perform pg_temp.as_u('74');
  if exists (select 1 from visit_feedback) or public.visit_measures()->'feedback' <> '{"all":0,"pressure":0}' then raise exception 'LEAK: another company reads it'; end if;
  begin perform public.remove_feedback(b); raise exception 'LEAK: another company removed it'; exception when insufficient_privilege then null; end;
  perform pg_temp.as_u('73');
  perform public.remove_feedback(b);
end $$;
reset role;
select set_config('request.jwt.sub', '', false);

-- ---------- never in the learning store, and gone with the visit or the customer ----------
do $$ declare t text; n int; begin
  update tenants set ai_tenant_coach = true where id = '11111111-0000-0000-0000-000000000001';
  perform learning.export_interaction('7e000000-0000-4000-8000-0000000000a1');
  perform learning.export_interaction('7e000000-0000-4000-8000-0000000000a2');
  for t in select table_name from information_schema.tables where table_schema = 'learning' and table_type = 'BASE TABLE' loop
    execute format('select count(*) from learning.%I x where x::text ilike ''%%giraffe%%''', t) into n;
    if n > 0 then raise exception 'LEAK: a turnover is in learning.%', t; end if;
  end loop;
  delete from interactions where id = '7e000000-0000-4000-8000-0000000000a2';
  if not exists (select 1 from turnovers where id = '7e000000-0000-4000-8000-0000000000f1') then raise exception 'the turnover went with the second visit'; end if;
  delete from customers where external_ref = 'job:8001' and tenant_id = '11111111-0000-0000-0000-000000000001';
  if exists (select 1 from turnovers) then raise exception 'a turnover outlived the customer'; end if;
end $$;
select 'ALL TURNOVER TESTS PASSED';
