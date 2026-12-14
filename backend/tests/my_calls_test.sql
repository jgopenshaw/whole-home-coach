-- Upgrade 17: the tech's own call page and 7-day commitments. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
-- a manager for company 1 (no pod)
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
-- ids of people the signed-in roles below may not be able to see (row level security hides them)
select set_config('test.tech_b', (select id::text from members where email = 'tech.b@x.com'), false),
       set_config('test.other', (select id::text from members where email = 'admin@other.com'), false) \g /dev/null
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, started_at, ended_at, external_job_id) values
  ('d0000000-0000-4000-8000-000000000001', 'mc-1', 'sales', 'completed', now() - interval '2 days', now() - interval '2 days', 'J9'),
  ('d0000000-0000-4000-8000-000000000002', 'mc-2', 'tech', 'completed', now() - interval '40 days', now() - interval '40 days', 'J8');
reset role;
insert into scores (interaction_id, tenant_id, scorecard, total, max, scored_by, strengths, improvements, items)
  select id, tenant_id, 'sales_100', 72, 100, 'rule', '{"Asked what made today the day before anything else"}', '{"Ask how long they plan to stay"}', null from interactions where client_ref = 'mc-1';
insert into scores (interaction_id, tenant_id, scorecard, total, max, scored_by, items)
  select id, tenant_id, 'compliance', 90, 100, 'rule', '{"req":10,"done":9}' from interactions where client_ref = 'mc-1';
insert into insights (interaction_id, tenant_id, kind, source, payload) select id, tenant_id, 'communication', 'ai', '{"status":"draft","text":"Hi"}' from interactions where client_ref = 'mc-1';
-- the pod leader leaves a note and sets this week's commitment
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
insert into notes (interaction_id, kind, text) values ('d0000000-0000-4000-8000-000000000001', 'coaching', 'Great trust building at the door');
insert into commitments (member_id, text, focus, tenant_id, set_by) select id, 'Ask "how long do you plan to stay?" on every call', 'Discovery', '22222222-0000-0000-0000-000000000002', id from members where email = 'tech.a@x.com';
do $$ begin
  if (select tenant_id from commitments order by created_at desc limit 1) <> '11111111-0000-0000-0000-000000000001' then raise exception 'LEAK: commitment took a company from the browser'; end if;
  if (select a.email from commitments c join members a on a.id = c.set_by order by c.created_at desc limit 1) <> 'lead.a@x.com' then raise exception 'author not the signed-in leader'; end if;
end $$;
-- a pod leader cannot set a commitment for someone in another pod
do $$ begin
  insert into commitments (member_id, text) values (current_setting('test.tech_b')::uuid, 'x');
  raise exception 'LEAK: lead set a commitment outside the pod';
exception when insufficient_privilege then null; end $$;
-- a manager can, anywhere in the company; but not in another company
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
insert into commitments (member_id, text, focus) values (current_setting('test.tech_b')::uuid, 'Record static pressure on every visit', 'Process');
do $$ begin
  insert into commitments (member_id, text) values (current_setting('test.other')::uuid, 'x');
  raise exception 'LEAK: manager set a commitment in another company';
exception when insufficient_privilege then null; end $$;
-- the tech sees their page
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ declare p jsonb; v jsonb; begin
  p := public.my_calls(30);
  select x into v from jsonb_array_elements(p->'visits') x where x->>'id' = 'd0000000-0000-4000-8000-000000000001';
  if (v->>'score')::int <> 72 or v->'strengths'->>0 not like 'Asked what made today%' or v->'improvements'->>0 not like 'Ask how long%' then raise exception 'visit wrong: %', v; end if;
  if v->'leader_notes'->0->>'text' <> 'Great trust building at the door' or v->'leader_notes'->0->>'by' <> 'Lead A' then raise exception 'leader note missing: %', v; end if;
  if (v->>'reviewed')::boolean is not true then raise exception 'a note from the leader should mark it reviewed'; end if;
  if v->>'followup' <> 'draft' then raise exception 'follow-up status missing: %', v; end if;
  if (v->'compliance'->>'req')::int <> 10 then raise exception 'compliance missing'; end if;
  if exists (select 1 from jsonb_array_elements(p->'visits') x where x->>'id' = 'd0000000-0000-4000-8000-000000000002') then raise exception 'visit older than 30 days listed'; end if;
  if p->'commitment'->>'focus' <> 'Discovery' or p->'commitment'->>'by' <> 'Lead A' then raise exception 'commitment wrong: %', p->'commitment'; end if;
  if (p->'week'->>'visits')::int < 1 or (p->'week'->>'required')::int < 10 then raise exception 'week stats missing: %', p->'week'; end if;
  if jsonb_array_length(public.my_calls(60)->'visits') < 2 then raise exception '60 days should include the older visit'; end if;
end $$;
-- the tech cannot write their own commitment, change one, or read someone else's
do $$ begin insert into commitments (member_id, text) values (private.my_member(), 'self'); raise exception 'LEAK: tech wrote a commitment'; exception when insufficient_privilege then null; end $$;
update commitments set text = 'changed by tech';
do $$ begin if exists (select 1 from commitments where text = 'changed by tech') then raise exception 'LEAK: tech changed a commitment'; end if;
  if exists (select 1 from commitments c join members m on m.id = c.member_id where m.email = 'tech.b@x.com') then raise exception 'LEAK: tech A reads tech B commitment'; end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin
  if (select count(*) from commitments) <> 1 then raise exception 'tech B should read exactly their own commitment'; end if;
  if exists (select 1 from jsonb_array_elements(public.my_calls(30)->'visits') x where x->>'id' = 'd0000000-0000-4000-8000-000000000001') then raise exception 'LEAK: tech B sees tech A visit'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (select count(*) from commitments) <> 0 then raise exception 'LEAK: other company reads commitments'; end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000dead';
do $$ begin if public.my_calls(30) is not null then raise exception 'LEAK: a stranger got a calls page'; end if; end $$;
reset role;
select 'ALL MY CALLS TESTS PASSED';
