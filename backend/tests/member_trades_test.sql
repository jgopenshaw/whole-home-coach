-- 0.49.0: trades for each person. Who can set them, what is turned away, and that they stay in the company.
-- Run after admin_console_test.sql (uses its people). Fails loudly on a leak.
\set ON_ERROR_STOP 1
insert into teams (id, tenant_id, name) values ('cccccccc-0000-0000-0000-00000000000c', '22222222-0000-0000-0000-000000000002', 'Other pod') on conflict do nothing;
insert into members (id, tenant_id, team_id, email, full_name, role) values
  ('99999999-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'trade.tech@x.com', 'Trade Tech', 'tech'),
  ('99999999-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'trade.sales@x.com', 'Trade Sales', 'sales'),
  ('99999999-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', null, 'trade.mgr@x.com', 'Trade Manager', 'manager'),
  ('99999999-0000-0000-0000-000000000004', '22222222-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-00000000000c', 'trade.other@x.com', 'Other Tech', 'tech');
insert into auth.users values ('00000000-0000-0000-0000-000000000e71', 'trade.tech@x.com'), ('00000000-0000-0000-0000-000000000e72', 'trade.sales@x.com'),
  ('00000000-0000-0000-0000-000000000e73', 'trade.mgr@x.com');

-- where people start
do $$ begin
  if exists (select 1 from members where (role = 'tech') <> (trade is not null)) then raise exception 'a technician has no trade, or someone else has one'; end if;
  if exists (select 1 from members where trade <> 'hvac' or cardinality(sell_trades) > 0) then raise exception 'someone did not start fresh'; end if;
end $$;
-- people from before the update, and the migration again: technicians start as heating and cooling, and set trades are kept
alter table members disable trigger guard_member_trades;
update members set trade = null where id = '99999999-0000-0000-0000-000000000001';
update members set trade = 'electrical' where id = '99999999-0000-0000-0000-000000000004';
alter table members enable trigger guard_member_trades;
\ir ../supabase/migrations/20261229000034_member_trades.sql
do $$ begin
  if (select trade from members where id = '99999999-0000-0000-0000-000000000001') is distinct from 'hvac' then raise exception 'an existing technician has no trade'; end if;
  if (select trade from members where id = '99999999-0000-0000-0000-000000000004') <> 'electrical' then raise exception 'running it again reset a trade'; end if;
end $$;
set role authenticated;

-- technicians, salespeople, pod leaders and other companies cannot set them, in any way
do $$ declare u text; n int; begin
  foreach u in array array['00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000e71', '00000000-0000-0000-0000-000000000e72', '00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000d1'] loop
    perform set_config('request.jwt.sub', u, true);
    begin perform public.set_member_trades('99999999-0000-0000-0000-000000000001', 'plumbing'); raise exception 'LEAK: % set a trade', u;
    exception when insufficient_privilege then null; end;
    begin perform public.set_member_trades('99999999-0000-0000-0000-000000000002', null, array['hvac']); raise exception 'LEAK: % set a list', u;
    exception when insufficient_privilege then null; end;
    begin
      update members set trade = 'plumbing' where id = '99999999-0000-0000-0000-000000000001';
      get diagnostics n = row_count;
      if n > 0 then raise exception 'LEAK: % edited a trade directly', u; end if;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;

-- a manager sets them, in a fixed order with no repeats; bad input is turned away
set request.jwt.sub = '00000000-0000-0000-0000-000000000e73';
do $$ declare r jsonb; begin
  perform public.set_member_trades('99999999-0000-0000-0000-000000000001', 'plumbing');
  r := public.set_member_trades('99999999-0000-0000-0000-000000000002', null, array['water', 'hvac', 'water']);
  if r->'sell_trades' <> '["hvac", "water"]' then raise exception 'saved wrong: %', r; end if;
  if (select trade from members where id = '99999999-0000-0000-0000-000000000001') <> 'plumbing'
     or (select sell_trades from members where id = '99999999-0000-0000-0000-000000000002') <> array['hvac', 'water'] then raise exception 'not saved'; end if;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000001', 'water'); raise exception 'BAD: water saved for a technician'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000001', null); raise exception 'BAD: no trade saved'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000001', null, array['hvac']); raise exception 'BAD: a list saved for a technician'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000002', null, '{}'); raise exception 'BAD: an empty list saved'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000002', null, array['hvac', 'roof']); raise exception 'BAD: an unknown trade saved'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000002', null, array['hvac', null]); raise exception 'BAD: an empty trade saved'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000002', 'hvac', array['hvac']); raise exception 'BAD: both saved'; exception when invalid_parameter_value then null; end;
  begin perform public.set_member_trades((select id from members where role = 'lead' limit 1), 'hvac'); raise exception 'BAD: a trade saved for a pod leader'; exception when invalid_parameter_value then null; end;
  -- never their own, never another company's, never around the function
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000003', 'hvac'); raise exception 'LEAK: a manager set their own'; exception when insufficient_privilege then null; end;
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000004', 'plumbing'); raise exception 'LEAK: set in another company'; exception when insufficient_privilege then null; end;
  begin update members set sell_trades = '{water}' where id = '99999999-0000-0000-0000-000000000002'; raise exception 'LEAK: direct edit went through'; exception when insufficient_privilege then null; end;
  begin insert into members (email, full_name, role, sell_trades) values ('x1@x.com', 'X', 'sales', '{water}'); raise exception 'LEAK: added with trades'; exception when insufficient_privilege then null; end;
  if exists (select 1 from members where id = '99999999-0000-0000-0000-000000000004') then raise exception 'LEAK: another company is visible'; end if;
end $$;

-- the person's own app reads them
set request.jwt.sub = '00000000-0000-0000-0000-000000000e72';
do $$ begin if (public.my_member()).sell_trades <> array['hvac', 'water'] then raise exception 'the app does not see the trades'; end if; end $$;

-- a pod leader still adds people and switches them off, but cannot clear trades by a role change or by removing the person
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  insert into members (email, full_name, role, team_id) values ('trade.new@x.com', 'New Tech', 'tech', 'aaaaaaaa-0000-0000-0000-00000000000a');
  if (select trade from members where email = 'trade.new@x.com') <> 'hvac' then raise exception 'a new technician has no trade'; end if;
  update members set active = false where id = '99999999-0000-0000-0000-000000000002';
  if (select active from members where id = '99999999-0000-0000-0000-000000000002') then raise exception 'a pod leader could not switch a person off'; end if;
  update members set active = true where id = '99999999-0000-0000-0000-000000000002';
  begin update members set role = 'tech' where id = '99999999-0000-0000-0000-000000000002'; raise exception 'LEAK: a pod leader cleared the trades'; exception when insufficient_privilege then null; end;
  begin delete from members where id = '99999999-0000-0000-0000-000000000002'; raise exception 'LEAK: a pod leader removed the person'; exception when insufficient_privilege then null; end;
  delete from members where email = 'trade.new@x.com';
end $$;

-- a manager changes a role: the trades start over
set request.jwt.sub = '00000000-0000-0000-0000-000000000e73';
do $$ declare m members; begin
  update members set role = 'tech' where id = '99999999-0000-0000-0000-000000000002' returning * into m;
  if m.trade is distinct from 'hvac' or m.sell_trades <> '{}' then raise exception 'wrong start as a technician: %', m; end if;
  update members set role = 'sales' where id = '99999999-0000-0000-0000-000000000002' returning * into m;
  if m.trade is not null or m.sell_trades <> '{}' then raise exception 'wrong start as a salesperson: %', m; end if;
end $$;

reset role; set role anon;
do $$ begin
  begin perform public.set_member_trades('99999999-0000-0000-0000-000000000001', 'hvac'); raise exception 'LEAK: anonymous set a trade'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from events where type = 'team.trades_set' and payload->>'by' = '99999999-0000-0000-0000-000000000003') <> 2 then raise exception 'not logged'; end if;
end $$;
delete from events where type = 'team.trades_set';
delete from members where id::text like '99999999-0000-0000-0000-%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000000e7_';
select 'ALL MEMBER TRADES TESTS PASSED';
