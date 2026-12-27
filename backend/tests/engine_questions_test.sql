-- Questions the AI wrote (0.46.0): who can see, add and dismiss them, and that they stay in the company and out of the
-- learning store. Run after question_library_test.sql and prepare_test.sql. Fails loudly on a leak.
\set ON_ERROR_STOP 1
update tenants set ai_tenant_coach = true, ai_shared_learning = true, outside_ai = true where slug = 'pilot';
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, kind, status, started_at, process_snapshot, field_data)
  select ('e0e0e0e0-0000-4000-8000-00000000000' || n)::uuid, 'eng-' || n, 'sales', 'sales_consult', 'completed', now() - interval '2 hours', '{"name":"Expert","version":1}',
         '{"written":[{"text":"What does zebra look like for {{person}}?","stage":"ladder","rung":"effect","answered":true,"opened":true}]}'
    from generate_series(1, 4) n;
insert into consent_events (interaction_id, decision, method, all_parties)
  select ('e0e0e0e0-0000-4000-8000-00000000000' || n)::uuid, 'granted', 'verbal', true from generate_series(1, 3) n;
reset role;

create temp table k (name text, key text);
grant select on k to authenticated;
-- the server saves the clean copies; running it again replaces them
set role service_role;
do $$ declare z jsonb := '[{"text":"What does zebra look like for {{person}}?","stage":"ladder","rung":"effect","topic":"any","opened":true},{"text":"What would a perfect zebra be?","stage":"outcome","rung":null,"topic":"general"}]'; begin
  if public.save_engine_questions('e0e0e0e0-0000-4000-8000-000000000001', z) <> 2 then raise exception 'not saved'; end if;
  if public.save_engine_questions('e0e0e0e0-0000-4000-8000-000000000001', z) <> 2 then raise exception 'a second run should replace the first'; end if;
  perform public.save_engine_questions('e0e0e0e0-0000-4000-8000-000000000002', jsonb_set(z, '{0,opened}', 'false'));
  -- no consent on the visit: nothing kept
  if public.save_engine_questions('e0e0e0e0-0000-4000-8000-000000000004', z) <> 0 then raise exception 'LEAK: kept without consent'; end if;
end $$;
reset role;
-- consent taken back, or outside AI switched off: nothing is kept, and that visit's earlier copies go
do $$ declare z jsonb := '[{"text":"How does the zebra feel?","stage":"ladder","rung":"effect","topic":"any"}]'; v uuid := 'e0e0e0e0-0000-4000-8000-000000000003'; begin
  if public.save_engine_questions(v, z) <> 1 then raise exception 'not saved'; end if;
  update tenants set outside_ai = false where slug = 'pilot';
  if public.save_engine_questions(v, z) <> 0 then raise exception 'LEAK: kept with outside AI off'; end if;
  if exists (select 1 from engine_questions where interaction_id = v) then raise exception 'the earlier copies are still there'; end if;
  update tenants set outside_ai = true where slug = 'pilot';
  perform public.save_engine_questions(v, z);
  insert into consent_events (tenant_id, interaction_id, decision, method, at) select tenant_id, id, 'revoked', 'verbal', now() + interval '1 minute' from interactions where id = v;
  if public.save_engine_questions(v, z) <> 0 then raise exception 'LEAK: kept after consent was taken back'; end if;
  if exists (select 1 from engine_questions where interaction_id = v) then raise exception 'the earlier copies are still there'; end if;
end $$;
insert into k select 'person', key from engine_questions where text like '%{{person}}%' limit 1;
insert into k select 'outcome', key from engine_questions where stage = 'outcome' limit 1;

-- nobody reads or writes the tables directly; a tech cannot use the list; nobody signed in can save copies
set role authenticated;
do $$ declare who text; begin
  foreach who in array array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1'] loop
    perform set_config('request.jwt.sub', who, true);
    begin perform 1 from engine_questions; raise exception 'LEAK: % read the table', who; exception when insufficient_privilege then null; end;
    begin perform 1 from engine_question_choices; raise exception 'LEAK: % read the choices', who; exception when insufficient_privilege then null; end;
    begin insert into engine_question_choices (tenant_id, key, choice) values ('11111111-0000-0000-0000-000000000001', md5('x'), 'added'); raise exception 'LEAK: % wrote a choice', who; exception when insufficient_privilege then null; end;
    begin perform public.save_engine_questions('e0e0e0e0-0000-4000-8000-000000000001', '[]'); raise exception 'LEAK: % saved copies', who; exception when insufficient_privilege then null; end;
  end loop;
  -- a tech and a team lead: not the list, not the buttons
  foreach who in array array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1'] loop
    perform set_config('request.jwt.sub', who, true);
    begin perform public.review_engine_questions(); raise exception 'LEAK: % saw the list', who; exception when insufficient_privilege then null; end;
    begin perform public.add_engine_question((select key from k where name = 'person'), 'What?'); raise exception 'LEAK: % added one', who; exception when insufficient_privilege then null; end;
    begin perform public.dismiss_engine_question((select key from k where name = 'person')); raise exception 'LEAK: % dismissed one', who; exception when insufficient_privilege then null; end;
  end loop;
end $$;

-- the manager sees totals, never which rep or visit
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare r jsonb := public.review_engine_questions(); q jsonb := r->'questions'->0; lib jsonb; n int; begin
  if jsonb_array_length(r->'questions') <> 2 or q->>'text' <> 'What does zebra look like for {{person}}?' or (q->>'visits')::int <> 2 or (q->>'opened')::int <> 1 or not (r->>'outside_ai')::boolean then raise exception 'list wrong: %', r; end if;
  if (select array_agg(x order by x) from jsonb_object_keys(q) x) <> array['key','opened','rung','stage','text','topic','visits'] or r::text ilike '%e0e0e0e0%' then raise exception 'LEAK: the list says more than it should: %', q; end if;
  -- add it, in the manager's own wording; what was in the library stays
  perform public.set_question_library('{"added":[{"id":"co.1","stage":"frame","topic":"general","track":"sales","text":"What brought us here?"}]}');
  n := (select jsonb_array_length(question_library->'added') from tenants where id = private.my_tenant());
  lib := public.add_engine_question(q->>'key', '  What does a zebra night look like for {{person}}? ', 'comfort');
  if jsonb_array_length(lib->'added') <> n + 1 or lib->'added'->n->>'text' <> 'What does a zebra night look like for {{person}}?' or lib->'added'->n->>'set' <> 'discovery'
     or lib->'added'->n->>'source' <> 'engine' or lib->'added'->n->>'topic' <> 'comfort' or lib->'added'->n->>'rung' <> 'effect' or (lib->'added'->n->>'added_at')::timestamptz::date is null then raise exception 'added wrong: %', lib; end if;
  -- it is off the list, and cannot be added twice
  begin perform public.add_engine_question(q->>'key', 'What?'); raise exception 'added twice'; exception when invalid_parameter_value then null; end;
  perform public.dismiss_engine_question((select key from k where name = 'outcome'));
  if jsonb_array_length(public.review_engine_questions()->'questions') <> 0 then raise exception 'still on the list'; end if;
  begin perform public.dismiss_engine_question(md5('nothing')); raise exception 'dismissed nothing'; exception when invalid_parameter_value then null; end;
  -- saving the library from the console keeps its place in the template; a bad place is turned away
  lib := public.set_question_library(lib);
  if lib->'added'->n->>'set' <> 'discovery' or lib->'added'->0 ? 'set' then raise exception 'the place was lost: %', lib; end if;
  begin perform public.set_question_library(jsonb_set(lib, array['added', n::text, 'stage'], '"must"')); raise exception 'bad place saved'; exception when invalid_parameter_value then null; end;
  begin perform public.set_question_library(jsonb_set(lib, array['added', n::text, 'set'], '"contract"')); raise exception 'bad set saved'; exception when invalid_parameter_value then null; end;
end $$;
-- every rep in the company gets it; another company sees nothing at all
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if not exists (select 1 from tenants where question_library::text ilike '%zebra%') then raise exception 'the reps do not get it'; end if;
end $$;
reset role;
do $$ begin
  update members set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000c1';
  if not found then raise exception 'no member of the other company, so this test proves nothing'; end if;
end $$;
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if private.my_role() <> 'admin' then raise exception 'the other company needs an admin here'; end if;
  if public.review_engine_questions()::text ilike '%zebra%' then raise exception 'LEAK: another company saw the list'; end if;
  begin perform public.add_engine_question((select key from k where name = 'person'), 'What?'); raise exception 'LEAK: another company added it'; exception when invalid_parameter_value then null; end;
  begin perform public.dismiss_engine_question((select key from k where name = 'outcome')); raise exception 'LEAK: another company dismissed it'; exception when invalid_parameter_value then null; end;
  if exists (select 1 from tenants where question_library::text ilike '%zebra%') then raise exception 'LEAK: another company read the library'; end if;
end $$;
reset role;

-- the learning store gets none of it
do $$ declare lid text; t record; n int; begin
  lid := learning.export_interaction('e0e0e0e0-0000-4000-8000-000000000001');
  if lid is null then raise exception 'the visit was not exported, so this test proves nothing'; end if;
  for t in select table_name from information_schema.tables where table_schema = 'learning' and table_type = 'BASE TABLE' loop
    execute format('select count(*) from learning.%I x where to_jsonb(x)::text ilike ''%%zebra%%''', t.table_name) into n;
    if n > 0 then raise exception 'LEAK: a question reached learning.%', t.table_name; end if;
  end loop;
end $$;

-- the update runs twice safely, and deleting a visit deletes what it added to the list; the library keeps its question
\ir ../supabase/migrations/20261227000031_engine_questions.sql
do $$ declare n int := (select count(*) from engine_questions); begin
  delete from interactions where id = 'e0e0e0e0-0000-4000-8000-000000000001';
  if n = 0 or (select count(*) from engine_questions) <> n - 2 then raise exception 'the visit''s questions were not deleted with it'; end if;
  if not exists (select 1 from tenants where question_library::text ilike '%zebra%') then raise exception 'the library lost its question'; end if;
  if (select count(*) from engine_question_choices) <> 2 then raise exception 'the choices were lost'; end if;
end $$;
update tenants set ai_tenant_coach = false, ai_shared_learning = false where slug = 'pilot';
select 'ALL ENGINE QUESTIONS TESTS PASSED';
