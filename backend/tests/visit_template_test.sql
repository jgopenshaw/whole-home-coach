-- 0.50.0: The Whole-Home Visit. Lead cards, the new company details, the Plumbing section and the table close:
-- who can change or approve what, what is turned away, and that it all stays in the company.
-- Run after member_trades_test.sql (uses its people). Fails loudly on a leak.
\set ON_ERROR_STOP 1
insert into members (id, tenant_id, team_id, email, full_name, role) values
  ('99999999-0000-0000-0000-000000000011', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'visit.sales@x.com', 'Visit Sales', 'sales'),
  ('99999999-0000-0000-0000-000000000012', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'visit.lead@x.com', 'Visit Lead', 'lead'),
  ('99999999-0000-0000-0000-000000000013', '11111111-0000-0000-0000-000000000001', null, 'visit.mgr@x.com', 'Visit Manager', 'manager'),
  ('99999999-0000-0000-0000-000000000014', '22222222-0000-0000-0000-000000000002', null, 'visit.othermgr@x.com', 'Other Manager', 'manager'),
  ('99999999-0000-0000-0000-000000000015', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'visit.tech@x.com', 'Visit Tech', 'tech'),
  ('99999999-0000-0000-0000-000000000016', '11111111-0000-0000-0000-000000000001', null, 'visit.farsales@x.com', 'Far Sales', 'sales');
insert into auth.users values ('00000000-0000-0000-0000-000000000f71', 'visit.sales@x.com'), ('00000000-0000-0000-0000-000000000f72', 'visit.lead@x.com'),
  ('00000000-0000-0000-0000-000000000f73', 'visit.mgr@x.com'), ('00000000-0000-0000-0000-000000000f74', 'visit.othermgr@x.com'),
  ('00000000-0000-0000-0000-000000000f75', 'visit.tech@x.com'), ('00000000-0000-0000-0000-000000000f76', 'visit.farsales@x.com');
\ir ../supabase/migrations/20261229000035_visit_template.sql
create temp table cards as select '{"cards":[{"id":"tuneup","name":"Tune-up","say":"the tune-up","ask":"What made you want to get it looked at now?","behind":"","bridge":"Can I check the rest?","base":"","first":["hvac","air"],"then":["ins","elec","wh","plumb","water"],"on":true}]}'::jsonb as d;
grant select on cards to authenticated;
create function pg_temp.as_user(n text) returns void language sql as $$ select set_config('request.jwt.sub', '00000000-0000-0000-0000-000000000f7' || n, false) $$;
set role authenticated;

-- ---------- lead cards ----------
do $$ declare u text; bad jsonb; g jsonb := (select d from cards); begin
  foreach u in array array['1', '2', '5'] loop
    perform pg_temp.as_user(u);
    begin perform public.set_lead_cards(g); raise exception 'LEAK: % set the lead cards', u; exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.as_user('3');
  begin perform public.set_platform_default('lead_cards', g); raise exception 'LEAK: a manager set the platform cards'; exception when insufficient_privilege then null; end;
  if public.set_lead_cards(g) <> g then raise exception 'saved wrong'; end if;
  foreach bad in array array['{}', '{"cards":[]}', jsonb_set(g, '{cards,0,ask}', '""'), jsonb_set(g, '{cards,0,first}', '[]'),
      jsonb_set(g, '{cards,0,first}', '["hvac"]'), jsonb_set(g, '{cards,0,then}', '["ins","elec","wh","plumb","water","air"]'),
      jsonb_set(g, '{cards,0,on}', 'false'), jsonb_set(g, '{cards,0,base}', '"A B"'), jsonb_set(g, '{cards,0,extra}', '1'),
      jsonb_set(g, '{cards,0,name}', to_jsonb(repeat('x', 61))), g || '{"more":1}'] loop
    begin perform public.set_lead_cards(bad); raise exception 'BAD CARDS SAVED: %', bad; exception when invalid_parameter_value then null; end;
  end loop;
  if public.lead_cards()->'company' <> g then raise exception 'a refused save changed the cards'; end if;
  begin update tenants set lead_cards = null where id = '11111111-0000-0000-0000-000000000001'; if found then raise exception 'direct edit went through'; end if;
  exception when insufficient_privilege then null; end;
  perform pg_temp.as_user('5');
  if public.lead_cards()->'company' <> g then raise exception 'a tech does not see the company cards'; end if;
  perform pg_temp.as_user('4');
  if public.lead_cards()->>'company' is not null then raise exception 'LEAK: another company sees the cards'; end if;
end $$;

-- ---------- company details ----------
do $$ declare r jsonb; bad jsonb; begin
  perform pg_temp.as_user('3');
  r := public.set_company_profile('{"company_name":"Demo","trades_offered":["water","hvac","water"],"health_check_time":" about 30 minutes "}');
  if r->'trades_offered' <> '["hvac","water"]' or r->>'health_check_time' <> 'about 30 minutes' or r->>'table_close_pct' <> '3' or r->>'table_close_approver' <> 'manager' then
    raise exception 'company details saved wrong: %', r; end if;
  foreach bad in array array['{"trades_offered":["roofing"]}', '{"trades_offered":"hvac"}', '{"table_close_pct":26}', '{"table_close_pct":-1}', '{"table_close_pct":"3"}', '{"table_close_approver":"sales"}']::jsonb[] loop
    begin perform public.set_company_profile(bad); raise exception 'BAD DETAIL SAVED: %', bad; exception when invalid_parameter_value then null; end;
  end loop;
  perform pg_temp.as_user('5');
  if not public.ask_company_detail('trades_offered') then raise exception 'a new detail cannot be asked for'; end if;
  begin perform public.set_company_profile('{"table_close_pct":20}'); raise exception 'LEAK: a tech changed the limit'; exception when insufficient_privilege then null; end;
end $$;
-- the Plumbing section can be changed like the others
select pg_temp.as_user('3');
select public.set_hh_catalog('{"sections":{"plumb":{"name":"Plumbing","fields":{"pipe":{"l":"Pipe type"}}}}}') is not null as plumb_saved;

-- ---------- the table close ----------
create temp table asks (k text, id uuid);
grant all on asks to authenticated;
do $$ declare r jsonb; u text; begin
  -- only a salesperson can ask, within the limit, with a reason
  foreach u in array array['2', '3', '5'] loop
    perform pg_temp.as_user(u);
    begin perform public.ask_table_close(gen_random_uuid(), 'Bundle', 18200, 500, 'crews open'); raise exception 'LEAK: % asked', u; exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.as_user('1');
  begin perform public.ask_table_close(null, 'Bundle', 18200, 546.01, 'crews open'); raise exception 'over the limit'; exception when invalid_parameter_value then null; end;
  begin perform public.ask_table_close(null, 'Bundle', 18200, 0, 'crews open'); raise exception 'zero'; exception when invalid_parameter_value then null; end;
  begin perform public.ask_table_close(null, 'Bundle', 18200, -5, 'crews open'); raise exception 'negative'; exception when invalid_parameter_value then null; end;
  begin perform public.ask_table_close(null, 'Bundle', null, 5, 'crews open'); raise exception 'no price'; exception when invalid_parameter_value then null; end;
  begin perform public.ask_table_close(null, 'Bundle', 18200, 500, ' '); raise exception 'no reason'; exception when invalid_parameter_value then null; end;
  r := public.ask_table_close('77777777-0000-0000-0000-000000000001', 'The whole-home bundle', 18200, 546, 'Two crews are open Thursday');
  if r->>'status' <> 'pending' or (r->>'max')::numeric <> 546 or (r->>'price')::numeric <> 17654 or r->>'by' is not null then raise exception 'asked wrong: %', r; end if;
  insert into asks values ('first', (r->>'id')::uuid);
  -- the app cannot write the table, or approve its own request
  begin update price_requests set status = 'approved'; raise exception 'LEAK: wrote the table'; exception when insufficient_privilege then null; end;
  begin insert into price_requests (tenant_id, member_id, option_name, original, off, max_pct, reason, status) values ('11111111-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000011', 'x', 100, 50, 3, 'x', 'approved');
    raise exception 'LEAK: inserted an approval'; exception when insufficient_privilege then null; end;
  begin perform public.answer_table_close((r->>'id')::uuid, true); raise exception 'LEAK: approved their own'; exception when insufficient_privilege then null; end;
  if jsonb_array_length(public.open_table_closes()) <> 0 then raise exception 'LEAK: a salesperson sees the open list'; end if;
end $$;
do $$ declare u text; x uuid := (select id from asks where k = 'first'); r jsonb; begin
  -- pod leaders, technicians and other companies cannot answer it or see it in their list
  foreach u in array array['2', '4', '5', '6'] loop
    perform pg_temp.as_user(u);
    begin perform public.answer_table_close(x, true); raise exception 'LEAK: % answered', u; exception when insufficient_privilege then null; end;
    if jsonb_array_length(public.open_table_closes()) <> 0 then raise exception 'LEAK: % sees the open list', u; end if;
  end loop;
  perform pg_temp.as_user('4');
  if exists (select 1 from price_requests) then raise exception 'LEAK: another company reads the requests'; end if;
  perform pg_temp.as_user('6');
  if public.table_close_status(x) is not null or public.withdraw_table_close(x) then raise exception 'LEAK: another salesperson reached it'; end if;
  -- a manager sees it and approves, once
  perform pg_temp.as_user('3');
  r := public.open_table_closes();
  if jsonb_array_length(r) <> 1 or r->0->>'who' <> 'Visit Sales' then raise exception 'the manager does not see it: %', r; end if;
  r := public.answer_table_close(x, true);
  if r->>'status' <> 'approved' or r->>'by' <> 'Visit Manager' or r->>'decided_at' is null then raise exception 'approved wrong: %', r; end if;
  begin perform public.answer_table_close(x, false); raise exception 'answered twice'; exception when invalid_parameter_value then null; end;
  perform pg_temp.as_user('1');
  if public.table_close_status(x)->>'status' <> 'approved' then raise exception 'the salesperson does not see the answer'; end if;
  -- asking again for the same visit takes the first one back
  r := public.ask_table_close('77777777-0000-0000-0000-000000000001', 'The priority bundle', 15000, 100, 'crews open');
  if public.table_close_status(x)->>'status' <> 'withdrawn' then raise exception 'two answers for one visit'; end if;
  insert into asks values ('second', (r->>'id')::uuid);
end $$;
do $$ declare y uuid := (select id from asks where k = 'second'); r jsonb; begin
  -- the company lets pod leaders approve: their own pod only
  perform pg_temp.as_user('3');
  perform public.set_company_profile('{"table_close_approver":"lead"}');
  perform pg_temp.as_user('6');
  r := public.ask_table_close(null, 'Far bundle', 1000, 30, 'crews open');
  perform pg_temp.as_user('2');
  if jsonb_array_length(public.open_table_closes()) <> 1 then raise exception 'the pod leader sees the wrong list'; end if;
  begin perform public.answer_table_close((r->>'id')::uuid, true); raise exception 'LEAK: a leader answered another pod'; exception when insufficient_privilege then null; end;
  -- the limit went down after they asked: the approval is refused, and a no still works
  perform pg_temp.as_user('3');
  perform public.set_company_profile('{"table_close_approver":"lead","table_close_pct":0}');
  perform pg_temp.as_user('2');
  begin perform public.answer_table_close(y, true); raise exception 'approved over the new limit'; exception when invalid_parameter_value then null; end;
  if public.answer_table_close(y, false)->>'status' <> 'denied' then raise exception 'the no was not saved'; end if;
  -- 0 percent switches the table close off
  perform pg_temp.as_user('1');
  begin perform public.ask_table_close(null, 'Bundle', 18200, 1, 'crews open'); raise exception 'moved a price at 0 percent'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
-- an old request cannot be approved the next day
update price_requests set asked_at = now() - interval '13 hours' where option_name = 'Far bundle';
update tenants set company_profile = company_profile || '{"table_close_pct":3}' where id = '11111111-0000-0000-0000-000000000001';
set role authenticated;
do $$ declare z uuid := (select id from price_requests where option_name = 'Far bundle'); begin
  perform pg_temp.as_user('3');
  z := (select id from price_requests where option_name = 'Far bundle');
  if jsonb_array_length(public.open_table_closes()) <> 0 then raise exception 'an old request is still listed'; end if;
  begin perform public.answer_table_close(z, true); raise exception 'approved an old request'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from events where type = 'price.asked') <> 3 or (select count(*) from events where type = 'price.answered') <> 2 then raise exception 'not logged'; end if;
  if exists (select 1 from events where type like 'price.%' and payload::text like '%crews%') then raise exception 'the reason went into the log'; end if;
  if not exists (select 1 from events where type = 'settings.lead_cards_set') then raise exception 'cards not logged'; end if;
end $$;
-- a deleted visit takes its requests with it
insert into interactions (id, tenant_id, client_ref, member_id, track) values ('77777777-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'vt1', '99999999-0000-0000-0000-000000000011', 'sales');
delete from interactions where id = '77777777-0000-0000-0000-000000000001';
do $$ begin if exists (select 1 from price_requests where visit_id = '77777777-0000-0000-0000-000000000001') then raise exception 'requests kept after the visit was deleted'; end if; end $$;
-- signed out: nothing
set role anon;
do $$ begin
  begin perform public.lead_cards(); raise exception 'LEAK: anonymous read the cards'; exception when insufficient_privilege then null; end;
  begin perform public.open_table_closes(); raise exception 'LEAK: anonymous read the requests'; exception when insufficient_privilege then null; end;
  begin perform 1 from price_requests; raise exception 'LEAK: anonymous read the table'; exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from price_requests;
update tenants set lead_cards = null, hh_catalog = null, company_profile = '{}';
\echo ALL VISIT TEMPLATE TESTS PASSED
