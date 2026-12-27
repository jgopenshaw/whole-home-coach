-- The Prepare step (0.45.0): the rep's own weak questions come back to them only, and no question text reaches the
-- learning store. Run after learning_test.sql and discovery_test.sql. Fails loudly on a leak.
\set ON_ERROR_STOP 1
update tenants set ai_tenant_coach = true, ai_shared_learning = true where slug = 'pilot';
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, kind, status, started_at, process_snapshot, field_data) values
  ('9b9b9b9b-0000-4000-8000-000000000001', 'prep-1', 'sales', 'sales_consult', 'completed', now() - interval '3 hours', '{"name":"Expert","version":1}',
   '{"prepare":{"v":1,"q":"How do you feel about your zebra bills?","asked":true}}'),
  ('9b9b9b9b-0000-4000-8000-000000000002', 'prep-2', 'sales', 'sales_consult', 'in_progress', now() - interval '1 hour', '{"name":"Expert","version":1}',
   '{"prepare":{"v":1,"q":"How is that affecting you?","asked":false}}');
insert into checklist_results (interaction_id, step_id, item_id, label, kind, value) values
  ('9b9b9b9b-0000-4000-8000-000000000001', 'x_prepare', 'e_better_q', 'The question I will ask better today', 'text', '"How do you feel about your zebra bills?"');
reset role;
insert into scores (interaction_id, tenant_id, scorecard, total, max, tier, scored_by, items)
select id, tenant_id, 'discovery', 55, 100, 'Developing', 'transcript',
  '{"questions":6,"open":3,"habits":{"closed":2},"parts":[],"best":{"text":"How does the zebra affect you?","rung":"effect","topic":"comfort"},
    "weak":[{"kind":"closed","text":"Do you have a zebra?","topic":"dust","better":"x5.13","moment":{"at":"4:10"}}]}'::jsonb
  from interactions where client_ref = 'prep-1';

-- the rep gets their weak questions and what they prepared, newest first
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ declare d jsonb := public.my_discovery(30); v jsonb; begin
  select x into v from jsonb_array_elements(d->'visits') x where x->>'id' = '9b9b9b9b-0000-4000-8000-000000000001';
  if v->'weak'->0->>'text' is distinct from 'Do you have a zebra?' or v->'weak'->0->>'better' <> 'x5.13' then
    raise exception 'weak questions missing: %', v;
  end if;
  -- a visit scored before this update has no list (null), which is not the same as a clean visit (an empty list)
  if not exists (select 1 from jsonb_array_elements(d->'visits') x
                  where x->>'id' = 'dd0000dd-0000-4000-8000-000000000001' and x->'weak' = 'null'::jsonb) then
    raise exception 'an older visit should have no weak list';
  end if;
  if jsonb_array_length(d->'picks') <> 2 or d->'picks'->0->>'q' <> 'How is that affecting you?'
     or (d->'picks'->0->>'asked')::boolean or not (d->'picks'->1->>'asked')::boolean then
    raise exception 'picks wrong: %', d->'picks';
  end if;
end $$;
-- another tech in the same company, and another company, see none of it
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin
  if coalesce(public.my_discovery(30)::text, '') ilike '%zebra%' then raise exception 'LEAK: another tech got the questions'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if coalesce(public.my_discovery(30)::text, '') ilike '%zebra%' then raise exception 'LEAK: another company got the questions'; end if;
  if exists (select 1 from scores where items::text ilike '%zebra%') then raise exception 'LEAK: another company read the score'; end if;
end $$;
reset role;

-- the learning store gets the numbers, never the questions
do $$ declare lid text; t record; n int; s jsonb; begin
  lid := learning.export_interaction('9b9b9b9b-0000-4000-8000-000000000001');
  if lid is null then raise exception 'the visit was not exported, so this test proves nothing'; end if;
  for t in select table_name from information_schema.tables where table_schema = 'learning' and table_type = 'BASE TABLE' loop
    execute format('select count(*) from learning.%I x where to_jsonb(x)::text ilike ''%%zebra%%''', t.table_name) into n;
    if n > 0 then raise exception 'LEAK: a question reached learning.%', t.table_name; end if;
  end loop;
  select items into s from learning.scores where learning_id = lid and scorecard = 'discovery';
  if s is null or (s->>'open')::int <> 3 or s->'best'->>'rung' <> 'effect' or s ? 'weak' then
    raise exception 'the numbers should still be exported: %', s;
  end if;
  if (select items->'best'->>'text' from scores
       where interaction_id = '9b9b9b9b-0000-4000-8000-000000000001' and scorecard = 'discovery') is null then
    raise exception 'the visit lost its best question';
  end if;
end $$;

-- a copy made before the update is cleaned by it, and the update runs twice safely
alter table learning.scores disable trigger no_question_words;
insert into learning.scores (learning_id, scorecard, scored_by, total, max, items)
  select learning_id, 'discovery', 'leader', 41, 100, '{"open":4,"best":{"text":"zebra old copy","rung":"facts"}}'
    from learning.scores where scorecard = 'discovery' and items->>'questions' = '6' limit 1;
do $$ begin
  if not exists (select 1 from learning.scores where items::text ilike '%zebra%') then
    raise exception 'no old copy to clean, so this test proves nothing';
  end if;
end $$;
\ir ../supabase/migrations/20261227000030_prepare_step.sql
do $$ begin
  if exists (select 1 from learning.scores where items::text ilike '%zebra%') then raise exception 'LEAK: old copies were not cleaned'; end if;
  if not exists (select 1 from learning.scores where total = 41 and items->>'open' = '4' and items->'best'->>'rung' = 'facts') then
    raise exception 'too much was removed';
  end if;
end $$;
update tenants set ai_tenant_coach = false, ai_shared_learning = false where slug = 'pilot';
select 'ALL PREPARE TESTS PASSED';
