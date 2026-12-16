-- Know your buyer: the buyer read of each visit and what the apps learn from it. Run after rls_test.sql.
-- Proves: row level security (the tech's own visits, their pod leader, managers of the company, never another
-- company), the company comes from the visit, only fixed labels can be stored (no customer words), the table is
-- not exported to the learning store, and buyer_learning() returns counts for the caller's own company only.
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
-- tech A (pod A) runs three sales visits; tech B (pod B) runs one
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, started_at, outcome) values
  ('b0000000-0000-4000-8000-000000000001', 'br-1', 'sales', 'completed', now() - interval '3 days', 'Sold today'),
  ('b0000000-0000-4000-8000-000000000002', 'br-2', 'sales', 'completed', now() - interval '2 days', 'Not sold'),
  ('b0000000-0000-4000-8000-000000000003', 'br-3', 'sales', 'completed', now() - interval '1 days', 'Sold today');
insert into buyer_reads (interaction_id, tenant_id, suggested_style, confirmed_style, backup_style, confidence, pace, focus, delivery_first, detail, question_order, decisive_q, signals, people) values
  ('b0000000-0000-4000-8000-000000000001', '22222222-0000-0000-0000-000000000002', 'relater', 'relater', 'socializer', 90, 'measured', 'people', 'how', 'full', '{q1,q3,q4}', 'q3', 12, 1),
  ('b0000000-0000-4000-8000-000000000002', null, 'driver', 'analytical', null, 55, 'measured', 'results', 'rec', 'short', '{q1,q2,q3,q4,q5}', 'q4', 9, 2),
  ('b0000000-0000-4000-8000-000000000003', null, 'relater', 'relater', null, 80, 'measured', 'people', 'how', 'full', '{q1,q2,q3}', 'q3', 10, 1);
-- the visit's owner updates the read (upsert as the phone sends it)
insert into buyer_reads (interaction_id, confirmed_style, question_order) values ('b0000000-0000-4000-8000-000000000003', 'relater', '{q1,q2,q3,q4}')
  on conflict (interaction_id) do update set question_order = excluded.question_order;
-- only fixed labels: free text is refused in every column
do $$ begin
  begin insert into buyer_reads (interaction_id, confirmed_style) values ('b0000000-0000-4000-8000-000000000001', 'Karen is a nervous buyer'); raise exception 'LEAK: free text stored as a style';
  exception when check_violation then null; when unique_violation then null; end;
  begin update buyer_reads set question_order = '{"what did Karen say"}' where interaction_id = 'b0000000-0000-4000-8000-000000000001'; raise exception 'LEAK: free text stored as a question';
  exception when check_violation then null; end;
  begin update buyer_reads set pace = 'slow talker, elderly' where interaction_id = 'b0000000-0000-4000-8000-000000000001'; raise exception 'LEAK: free text stored as pace';
  exception when check_violation then null; end;
end $$;
reset role;
do $$ begin
  if (select tenant_id from buyer_reads where interaction_id = 'b0000000-0000-4000-8000-000000000001') <> '11111111-0000-0000-0000-000000000001' then raise exception 'LEAK: company taken from the browser'; end if;
  if (select question_order from buyer_reads where interaction_id = 'b0000000-0000-4000-8000-000000000003') <> '{q1,q2,q3,q4}' then raise exception 'update not saved'; end if;
  if exists (select 1 from information_schema.columns where table_name = 'buyer_reads' and data_type = 'text'
             and column_name not in ('suggested_style','confirmed_style','backup_style','pace','focus','delivery_first','detail','decisive_q')) then raise exception 'unexpected text column in buyer_reads'; end if;
end $$;
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
insert into interactions (id, client_ref, track, status, started_at, outcome) values ('b0000000-0000-4000-8000-000000000004', 'br-4', 'sales', 'completed', now() - interval '1 days', 'Sold today');
insert into buyer_reads (interaction_id, confirmed_style, delivery_first, question_order, decisive_q) values ('b0000000-0000-4000-8000-000000000004', 'driver', 'rec', '{q1,q4}', 'q4');
-- tech B cannot see or change tech A's reads, or write one for A's visit
do $$ begin
  if exists (select 1 from buyer_reads where interaction_id = 'b0000000-0000-4000-8000-000000000001') then raise exception 'LEAK: another pod''s tech sees the read'; end if;
  update buyer_reads set confirmed_style = 'driver' where interaction_id = 'b0000000-0000-4000-8000-000000000001';
  begin insert into buyer_reads (interaction_id, confirmed_style) values ('b0000000-0000-4000-8000-000000000002', 'driver') on conflict do nothing; raise exception 'LEAK: wrote a read for another tech''s visit';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin if (select confirmed_style from buyer_reads where interaction_id = 'b0000000-0000-4000-8000-000000000001') <> 'relater' then raise exception 'LEAK: another tech changed the read'; end if; end $$;
-- pod A's leader sees pod A's reads only; the leader cannot change them (the tech's own record)
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if (select count(*) from buyer_reads) <> 3 then raise exception 'pod leader should see the 3 pod A reads, sees %', (select count(*) from buyer_reads); end if;
  update buyer_reads set confirmed_style = 'driver' where interaction_id = 'b0000000-0000-4000-8000-000000000001';
end $$;
reset role;
do $$ begin if (select confirmed_style from buyer_reads where interaction_id = 'b0000000-0000-4000-8000-000000000001') <> 'relater' then raise exception 'leader changed the tech''s read'; end if; end $$;
-- the manager sees the whole company (4); another company's admin sees none
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin if (select count(*) from buyer_reads) <> 4 then raise exception 'manager should see 4, sees %', (select count(*) from buyer_reads); end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (select count(*) from buyer_reads) <> 0 then raise exception 'LEAK: another company sees buyer reads'; end if; end $$;
-- learning: counts only, for the caller's company, the same for any member (a tech learns from the whole company)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ declare j jsonb; begin
  j := buyer_learning(365);
  raise notice 'LEARN %', j;
  if (j->>'visits')::int <> 4 then raise exception 'visits %', j->>'visits'; end if;
  if (j->'questions'->'q3'->>'decisive')::int <> 2 or (j->'questions'->'q4'->>'decisive')::int <> 2 or (j->'questions'->'q1'->>'asked')::int <> 4 then raise exception 'question counts %', j->'questions'; end if;
  if (j->'styles'->'relater'->>'n')::int <> 2 or (j->'styles'->'relater'->>'sold')::int <> 2 or (j->'styles'->'relater'->>'kept')::int <> 2 then raise exception 'style counts %', j->'styles'; end if;
  if (j->'styles'->'analytical'->>'kept')::int <> 0 then raise exception 'kept counted a changed suggestion'; end if;
  if (j->'delivery'->'relater'->'how'->>'n')::int <> 2 or (j->'delivery'->'driver'->'rec'->>'sold')::int <> 1 then raise exception 'delivery counts %', j->'delivery'; end if;
  if j::text ~* '(karen|b0000000|tech|@x\.com|interaction)' then raise exception 'LEAK: learning returns more than counts: %', j; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (buyer_learning(365)->>'visits')::int <> 0 then raise exception 'LEAK: another company learns from our visits'; end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin if (buyer_learning(365)->>'visits')::int <> 0 then raise exception 'LEAK: someone outside any company gets counts'; end if; end $$;
reset role;
-- never in the learning store: no buyer table or column there, and exporting a visit copies nothing from it
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'learning' and table_name ~ 'buyer') then raise exception 'buyer table in the learning store'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'learning' and column_name in ('suggested_style','confirmed_style','backup_style','delivery_first','decisive_q','question_order')) then raise exception 'buyer column in the learning store'; end if;
  if pg_get_functiondef('learning.export_interaction(uuid)'::regprocedure) ~* 'buyer' then raise exception 'learning export reads buyer reads'; end if;
end $$;
-- leave the scratch database as it was for the tests that count visits (scoreboard, review queue): the read goes with its visit
delete from interactions where client_ref in ('br-1', 'br-2', 'br-3', 'br-4');
do $$ begin if exists (select 1 from buyer_reads where interaction_id::text like 'b0000000-%') then raise exception 'reads not removed with their visits'; end if; end $$;
select 'ALL BUYER READ TESTS PASSED';
