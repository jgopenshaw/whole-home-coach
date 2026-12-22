-- Upgrade 33: the learning loop. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, started_at) values
  ('aa0000aa-0000-4000-8000-000000000001', 'ql-1', 'sales', 'completed', now() - interval '3 days'),
  ('aa0000aa-0000-4000-8000-000000000002', 'ql-2', 'sales', 'completed', now() - interval '2 days');
-- the browser cannot write uses
do $$ begin
  begin insert into question_uses (tenant_id, interaction_id, question_id, track, buyer, answered, opened) values ('11111111-0000-0000-0000-000000000001', 'aa0000aa-0000-4000-8000-000000000001', 'x', 'sales', 'neutral', true, true);
    raise exception 'LEAK: a phone wrote a question use'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- the server records what each question opened (two calls)
insert into question_uses (tenant_id, interaction_id, question_id, track, buyer, answered, opened, doors)
select i.tenant_id, i.id, v.q, 'sales', v.b, v.a, v.o, case when v.o then 1 else 0 end
  from interactions i join (values
    ('ql-1', 'ladder.any.effect.1', 'relater', true, true), ('ql-1', 'ladder.any.effect.1', 'relater', true, false), ('ql-1', 'situation.system.facts.1', 'relater', true, false),
    ('ql-2', 'ladder.any.effect.1', 'driver', true, true), ('ql-2', 'situation.system.facts.1', 'driver', false, false), ('ql-2', 'situation.system.facts.1', 'neutral', true, true)) v(ref, q, b, a, o) on v.ref = i.client_ref;
-- anyone in the company reads the totals; answered uses only; per buyer type
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare y jsonb := public.question_yield(180); begin
  if y->>'on' <> 'true' or (y->>'calls')::int <> 2 then raise exception 'on or calls wrong: %', y; end if;
  if y->'questions'->'ladder.any.effect.1' <> '{"n": 3, "opened": 2, "by": {"driver": [1, 1], "relater": [2, 1]}}'::jsonb then raise exception 'effect totals wrong: %', y->'questions'; end if;
  if (y->'questions'->'situation.system.facts.1'->>'n')::int <> 2 or (y->'questions'->'situation.system.facts.1'->'by') ? 'neutral' then raise exception 'facts totals wrong: %', y->'questions'; end if;
  if exists (select 1 from question_uses) then raise exception 'LEAK: a phone reads question uses row by row'; end if;
end $$;
-- another company sees nothing of it; a stranger gets nothing
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if public.question_yield(180)->'questions' <> '{}'::jsonb then raise exception 'LEAK: another company reads the yield'; end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin if public.question_yield(180) is not null then raise exception 'LEAK: a stranger reads the yield'; end if; end $$;
-- the manager turns learning off; the library keeps it
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare r jsonb; begin
  r := public.set_question_library('{"hidden":[],"added":[],"learn":false}');
  if r->>'learn' <> 'false' then raise exception 'learn not saved: %', r; end if;
  if public.question_yield(180)->>'on' <> 'false' then raise exception 'yield still on'; end if;
  begin perform public.set_question_library('{"learn":"yes"}'); raise exception 'bad learn saved'; exception when invalid_parameter_value then null; end;
  r := public.set_question_library('{"hidden":[],"added":[]}');
  if r->>'learn' <> 'true' then raise exception 'learn should default to on'; end if;
end $$;
reset role;
-- deleting a visit deletes its uses
delete from interactions where client_ref = 'ql-2';
do $$ begin if exists (select 1 from question_uses where interaction_id = 'aa0000aa-0000-4000-8000-000000000002') then raise exception 'uses kept after the visit was deleted'; end if; end $$;
select 'ALL QUESTION LEARNING TESTS PASSED';
