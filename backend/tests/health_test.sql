-- Run after rls_test.sql (same scratch database). Phones report problems; only leaders read them.
\set ON_ERROR_STOP 1
-- Tech A (Pod A) reports an error and checks in, trying to pass as another company
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into client_errors (kind, message, tenant_id, member_id) values ('save_refused', 'scores: bad value', '22222222-0000-0000-0000-000000000002', gen_random_uuid());
insert into member_devices (member_id, tenant_id, app_version, platform, waiting) values (gen_random_uuid(), '22222222-0000-0000-0000-000000000002', '0.6.2', 'android', 3)
  on conflict (member_id) do update set waiting = excluded.waiting, last_seen = now();
insert into member_devices (member_id, tenant_id, app_version, platform, waiting) values (gen_random_uuid(), '22222222-0000-0000-0000-000000000002', '0.6.2', 'android', 5)
  on conflict (member_id) do update set waiting = excluded.waiting, last_seen = now();
-- a tech does not read error reports, even their own
do $$ begin if (select count(*) from client_errors) <> 0 then raise exception 'tech reads error reports'; end if; end $$;
-- Tech B (Pod B) sees nothing either
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin if (select count(*) from member_devices where platform = 'android') <> 0 then raise exception 'tech B sees tech A device'; end if; end $$;
-- Lead A (Pod A) sees Tech A's report, filed under Pilot Co and Tech A whatever the phone sent
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare e client_errors; d member_devices; begin
  select * into e from client_errors; select * into d from member_devices;
  if e.tenant_id <> '11111111-0000-0000-0000-000000000001' then raise exception 'tenant not forced on error report'; end if;
  if e.member_id <> (select id from members where email ilike 'tech.a@x.com') then raise exception 'member not forced on error report'; end if;
  if d.member_id <> e.member_id or d.waiting <> 5 then raise exception 'device check-in not one row per person: %', row_to_json(d); end if;
end $$;
-- Lead B (the other pod) does not see Pod A's phones or reports; a manager sees the whole company
reset role;
reset request.jwt.sub;   -- set up as the database owner, not as the last signed-in person
insert into members (tenant_id,team_id,email,full_name,role) values
 ('11111111-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','lead.b@x.com','Lead B','lead'),
 ('11111111-0000-0000-0000-000000000001',null,'mgr@x.com','Manager M','manager');
insert into auth.users values ('00000000-0000-0000-0000-0000000000b1','lead.b@x.com'),('00000000-0000-0000-0000-0000000000e1','mgr@x.com');
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ begin if (select count(*) from client_errors) + (select count(*) from member_devices) <> 0 then raise exception 'LEAK: leader of another pod sees Pod A phones'; end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin if (select count(*) from client_errors) <> 1 or (select count(*) from member_devices) <> 1 then raise exception 'manager does not see the company''s phones'; end if; end $$;
-- Tech B cannot change Tech A's phone row (their write lands on their own row)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
update member_devices set waiting = 99;
insert into member_devices (member_id, tenant_id, waiting) values ((select id from members where email ilike 'tech.a@x.com'), '11111111-0000-0000-0000-000000000001', 77)
  on conflict (member_id) do update set waiting = excluded.waiting;
reset role;
do $$ begin
  if (select waiting from member_devices where member_id = (select id from members where email ilike 'tech.a@x.com')) <> 5 then raise exception 'LEAK: Tech B changed Tech A''s phone row'; end if;
  if (select waiting from member_devices where member_id = (select id from members where email ilike 'tech.b@x.com')) <> 77 then raise exception 'Tech B''s own check-in not filed under Tech B'; end if;
end $$;
set role authenticated;
-- the other company's admin sees none of it
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (select count(*) from client_errors) + (select count(*) from member_devices) <> 0 then raise exception 'cross-company leak'; end if; end $$;
-- the report is for the server only
do $$ begin perform public.health_report(24); raise exception 'health_report callable by a user'; exception when insufficient_privilege then null; end $$;
reset role;
do $$ declare r jsonb; begin r := public.health_report(24);
  if not exists (select 1 from jsonb_array_elements(r) x where x->>'company' = 'Pilot Co' and jsonb_array_length(x->'phone_errors') = 1) then raise exception 'report misses the error: %', r; end if;
end $$;
select 'ALL HEALTH TESTS PASSED';
