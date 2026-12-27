-- Field captures (0.44.0): the homeowner's words the rep keeps stay with the visit and never reach the learning store.
-- Run after learning_test.sql. Fails loudly on a leak.
\set ON_ERROR_STOP 1
update tenants set ai_tenant_coach = true, ai_shared_learning = true where slug = 'pilot';
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, kind, customer_ref, started_at, process_snapshot, field_data)
  values ('7b7b7b7b-0000-4000-8000-000000000001','v-cap','sales','sales_consult','ST-C-778', '2026-12-27 15:00:00+00', '{"name":"Expert","version":1}',
          '{"captures":{"v":1,"lead":"Zebra Partner","reasons":[{"text":"zebra reason"}],"pains":[{"text":"zebra pain"}],"outcome":"zebra outcome"}}');
insert into checklist_results (interaction_id, step_id, item_id, label, kind, value) values
 ('7b7b7b7b-0000-4000-8000-000000000001','x_prepare','e_lead_source','How did this lead reach us?','pick','"Zebra Partner"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_arrive','e_reason1','Reason 1, in their words','text','"zebra reason"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_arrive','e_liked','What they liked about us','longtext','"zebra liked"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','e_top_pain','Top pain, in their words','text','"zebra pain"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','e_room','Rooms they named','text','"zebra room"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','e_person','People they named','text','"zebra person"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','e_outcome','Desired outcome, in their words','longtext','"zebra outcome"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_options','e_priorities','Priorities they circled','text','"zebra priority"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','fld_new','A box a leader added to the step','text','"zebra added"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','ss_disc','k_other','Main concern (their words)','text','"zebra other template"'),
 -- still useful, and not their words
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','e_ladder','Climb the ladder','task','"done"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','x_discovery','e_timing','Timing','pick','"This season"'),
 ('7b7b7b7b-0000-4000-8000-000000000001','ss_audit','k_model','Model number','text','"24ACC636"');
update interactions set status = 'completed', outcome = 'Follow up' where id = '7b7b7b7b-0000-4000-8000-000000000001';
reset role;

do $$ declare lid text; t record; n int; leak int := 0; begin
  lid := learning.export_interaction('7b7b7b7b-0000-4000-8000-000000000001');
  if lid is null then raise exception 'the visit was not exported, so this test proves nothing'; end if;
  -- every table of the learning store, searched whole
  for t in select table_name from information_schema.tables where table_schema = 'learning' and table_type = 'BASE TABLE' loop
    execute format('select count(*) from learning.%I x where to_jsonb(x)::text ilike ''%%zebra%%''', t.table_name) into n;
    if n > 0 then raise exception 'the homeowner''s words reached learning.%', t.table_name; end if;
  end loop;
  if (select count(*) from learning.checklist where learning_id = lid and item_id in ('e_ladder', 'e_timing', 'k_model')) <> 3 then
    raise exception 'ticks, picks and notes that are not their words should still be exported';
  end if;
  -- the visit itself keeps everything
  if (select count(*) from checklist_results where interaction_id = '7b7b7b7b-0000-4000-8000-000000000001') <> 13 then raise exception 'the visit lost answers'; end if;
  if (select field_data->'captures'->>'outcome' from interactions where id = '7b7b7b7b-0000-4000-8000-000000000001') <> 'zebra outcome' then raise exception 'the visit lost its captures'; end if;
end $$;

-- copies made before the update are cleaned out, and the update runs twice safely
insert into learning.checklist (learning_id, step_id, item_id, label, kind, value)
  select learning_id, 'x_arrive', 'e_reason2', 'Reason 2, in their words', 'text', '"zebra old copy"' from learning.checklist where item_id = 'k_model';
\ir ../supabase/migrations/20261227000029_captures_stay_home.sql
do $$ begin
  if exists (select 1 from learning.checklist where value::text ilike '%zebra%') then raise exception 'old copies were not removed'; end if;
  if not exists (select 1 from learning.checklist where item_id = 'k_model') then raise exception 'too much was removed'; end if;
end $$;

-- another company cannot read the visit's words
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from interactions where id = '7b7b7b7b-0000-4000-8000-000000000001') then raise exception 'another company read the captures'; end if;
end $$;
reset role;
update tenants set ai_tenant_coach = false, ai_shared_learning = false where slug = 'pilot';
select 'ALL CAPTURES TESTS PASSED';
