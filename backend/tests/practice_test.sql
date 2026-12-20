-- Upgrade 27: practice runs. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
-- a manager for company 1 (also made by my_calls_test.sql; either order works)
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
select set_config('test.tech_b', (select id::text from members where email = 'tech.b@x.com'), false) \g /dev/null

-- tech A saves a practice run; the company, pod and person come from the sign-in, not the browser
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into practice_runs (member_id, tenant_id, card, buyer, score, must_pts, ladder_pts, open_pts, one_pts, curious_pts, hidden_pts, questions, n_closed, n_move_on, ai)
  values (current_setting('test.tech_b')::uuid, '22222222-0000-0000-0000-000000000002', 'F', 'driver', 70, 10, 15, 20, 10, 5, 10, 6, 0, 1, false);
do $$ begin
  if (select m.email from practice_runs p join members m on m.id = p.member_id order by p.created_at desc limit 1) <> 'tech.a@x.com' then raise exception 'LEAK: practice run saved for someone else'; end if;
  if (select tenant_id from practice_runs order by created_at desc limit 1) <> '11111111-0000-0000-0000-000000000001' then raise exception 'LEAK: practice run took a company from the browser'; end if;
  if (select team_id from practice_runs order by created_at desc limit 1) <> 'aaaaaaaa-0000-0000-0000-00000000000a' then raise exception 'pod not from the sign-in'; end if;
end $$;
-- numbers and fixed labels only: no words fit anywhere, and the score must add up
do $$ begin insert into practice_runs (card, buyer, score) values ('My mom lives with us', 'driver', 0); raise exception 'LEAK: words stored as a card'; exception when check_violation then null; end $$;
do $$ begin insert into practice_runs (card, buyer, score) values ('A', 'she is 82', 0); raise exception 'LEAK: words stored as a buyer'; exception when check_violation then null; end $$;
do $$ begin insert into practice_runs (card, buyer, score, must_pts) values ('A', 'driver', 90, 25); raise exception 'a score that does not add up was saved'; exception when check_violation then null; end $$;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'practice_runs' and data_type in ('jsonb', 'json'))
    or (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'practice_runs' and data_type = 'text') <> 2 then
    raise exception 'practice_runs must only have its two fixed-value text columns';
  end if;
end $$;
-- no update, no delete
update practice_runs set score = 100, must_pts = 25, ladder_pts = 25, open_pts = 20, one_pts = 10, curious_pts = 10, hidden_pts = 10;
delete from practice_runs;
do $$ begin if not exists (select 1 from practice_runs where score = 70) then raise exception 'LEAK: a practice run was changed or deleted'; end if; end $$;

-- tech B saves one too
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
insert into practice_runs (card, buyer, score, must_pts, ladder_pts, open_pts, one_pts, curious_pts, hidden_pts) values ('C', 'disengaged', 40, 5, 5, 10, 10, 10, 0);
do $$ begin if exists (select 1 from practice_runs p join members m on m.id = p.member_id where m.email = 'tech.a@x.com') then raise exception 'LEAK: tech B reads tech A practice'; end if;
  if (select count(*) from practice_runs) <> 1 then raise exception 'tech B should see only their own run'; end if; end $$;

-- lead A sees their own pod (tech A), not pod B
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if not exists (select 1 from practice_runs p join members m on m.id = p.member_id where m.email = 'tech.a@x.com') then raise exception 'lead cannot see their pod practice'; end if;
  if exists (select 1 from practice_runs p join members m on m.id = p.member_id where m.email = 'tech.b@x.com') then raise exception 'LEAK: lead sees another pod practice'; end if;
end $$;
-- a manager sees the whole company
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin if (select count(*) from practice_runs) <> 2 then raise exception 'manager should see the company practice runs'; end if; end $$;
-- another company sees nothing
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if exists (select 1 from practice_runs) then raise exception 'LEAK: another company reads practice runs'; end if; end $$;
-- someone not on any team cannot save one
set request.jwt.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin insert into practice_runs (card, buyer, score) values ('A', 'driver', 0); raise exception 'LEAK: a stranger saved a practice run'; exception when insufficient_privilege then null; end $$;
reset role;
-- never part of the learning store
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'learning' and table_name ilike '%practice%') then raise exception 'practice must not be in the learning store'; end if;
end $$;
select 'ALL PRACTICE TESTS PASSED';
