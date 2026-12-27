-- Upgrade 31: the company's question library. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
set role authenticated;
-- a tech cannot change it, directly or through the function
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  begin perform public.set_question_library('{"hidden":["frame.general.-.s1"],"added":[]}'); raise exception 'LEAK: a tech changed the library';
  exception when insufficient_privilege then null; end;
end $$;
-- the manager saves it; bad input is turned away
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare r jsonb; begin
  r := public.set_question_library('{"hidden":["frame.general.-.s1"],"added":[{"id":"co.1","stage":"frame","topic":"general","rung":null,"track":"sales","text":"  What brought you to call us this week? ","fit":["driver","bogus"]}]}');
  if r->'added'->0->>'text' <> 'What brought you to call us this week?' or r->'added'->0->'fit' <> '["driver"]' or r->'hidden'->>0 <> 'frame.general.-.s1' then raise exception 'saved wrong: %', r; end if;
  begin perform public.set_question_library('{"added":[{"id":"co.2","stage":"nowhere","topic":"general","track":"sales","text":"What?"}]}'); raise exception 'bad stage saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_question_library(jsonb_build_object('added', jsonb_build_array(jsonb_build_object('id','co.3','stage','frame','topic','general','track','sales','text', repeat('x', 161))))); raise exception 'long text saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_question_library('{"added":[{"id":"Robert; drop","stage":"frame","topic":"general","track":"sales","text":"What?"}]}'); raise exception 'bad id saved';
  exception when invalid_parameter_value then null; end;
  -- the top rung is "fix"; one sent as "tie" (an older console) is saved as fix; no rung stays none
  r := public.set_question_library('{"added":[{"id":"co.1","stage":"ladder","topic":"any","rung":"tie","track":"sales","text":"What would that be worth?"},{"id":"co.2","stage":"ladder","topic":"any","rung":"fix","track":"sales","text":"What would fixing it mean?"},{"id":"co.3","stage":"frame","topic":"general","rung":null,"track":"sales","text":"What brought us here?"}]}');
  if r->'added'->0->>'rung' <> 'fix' or r->'added'->1->>'rung' <> 'fix' or r->'added'->2->>'rung' is not null then raise exception 'rung saved wrong: %', r; end if;
  begin perform public.set_question_library('{"added":[{"id":"co.4","stage":"ladder","topic":"any","rung":"close","track":"sales","text":"What?"}]}'); raise exception 'bad rung saved';
  exception when invalid_parameter_value then null; end;
  -- a direct edit of the row is refused
  begin update tenants set question_library = '{}' where id = '11111111-0000-0000-0000-000000000001'; if found then raise exception 'direct edit went through'; end if;
  exception when insufficient_privilege then null; end;
  if not exists (select 1 from events where type = 'settings.question_library_set') then raise exception 'not logged'; end if;
end $$;
-- everyone in the company reads it (the phones need it); another company does not
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if (select question_library->'added'->0->>'id' from tenants where id = '11111111-0000-0000-0000-000000000001') is distinct from 'co.1' then raise exception 'the tech cannot read the library'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from tenants where id = '11111111-0000-0000-0000-000000000001') then raise exception 'LEAK: another company reads the library'; end if;
  if (select question_library from tenants where id = private.my_tenant()) <> '{}'::jsonb then raise exception 'another company changed'; end if;
end $$;
reset role;
select 'ALL QUESTION LIBRARY TESTS PASSED';
