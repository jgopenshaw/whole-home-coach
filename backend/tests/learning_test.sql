-- De-identified learning store: run after rls_test.sql. Fails loudly if customer data leaks.
\set ON_ERROR_STOP 1
-- the AI service role only; nobody signed in can see the learning schema
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin begin perform 1 from learning.interactions; raise exception 'apps can read learning'; exception when insufficient_privilege then null; end; end $$;
reset role;

-- a completed sales visit with a customer and a talkative transcript (as the phone and server would write it)
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into customers (external_ref, name, phone, email, address, city, state, postal_code) values ('ST-C-778', 'Karen Alvarez', '480-555-0142', 'karen.alvarez@mail.com', '4120 E Example Rd', 'Phoenix', 'AZ', '85016');
insert into interactions (id, client_ref, track, kind, customer_ref, started_at, process_snapshot, field_data, location_state)
  values ('7a7a7a7a-0000-4000-8000-000000000001','v-2','sales','sales_consult','ST-C-778', '2026-12-08 15:04:00+00', '{"name":"Consult","version":3}',
          '{"job":{"id":"ST-48255","booked":"Comfort consult"}}', 'AZ');
insert into consent_events (interaction_id, decision, method, parties, state) values ('7a7a7a7a-0000-4000-8000-000000000001','granted','verbal_on_recording','{Karen,Tom}','AZ');
insert into transcript_segments (interaction_id, source, start_ms, end_ms, speaker, text, client_ref) values
 ('7a7a7a7a-0000-4000-8000-000000000001','server_final',0,4000,'employee','Hi Karen, I''m Tech from Pilot Co. Is Tom home too?','f0'),
 ('7a7a7a7a-0000-4000-8000-000000000001','server_final',4000,9000,'customer','Yes. Call me at 480-555-0142 or email karen.alvarez@mail.com, we live at 4120 E Example Rd, zip code 85016.','f1'),
 ('7a7a7a7a-0000-4000-8000-000000000001','server_final',9000,14000,'customer','My card is 4111 1111 1111 1111 and my daughter Melissa has allergies. Mrs. Ortiz next door replaced hers.','f2'),
 ('7a7a7a7a-0000-4000-8000-000000000001','server_final',14000,18000,'employee','Your 36000 BTU unit is 14 years old; the 16 SEER2 option is $12,400.','f3');
-- the TV in the next room, as the speaker filter marks it
insert into transcript_segments (interaction_id, source, start_ms, end_ms, speaker, text, client_ref, relevance, relevance_by) values
 ('7a7a7a7a-0000-4000-8000-000000000001','server_final',18000,21000,'other','Tonight on Channel Five: storms move into the valley','f4','background','speaker_filter');
insert into checklist_results (interaction_id, step_id, item_id, label, kind, value) values
 ('7a7a7a7a-0000-4000-8000-000000000001','ss_disc','k_concern','Main concern (their words)','text','"Karen says the upstairs is hot, call 480 555 0142"');
insert into options (interaction_id, position, title, price, chosen) values ('7a7a7a7a-0000-4000-8000-000000000001',0,'16 SEER2 matched system',12400,true);
update interactions set status = 'completed', outcome = 'Sold today', sold_amount = 12400 where id = '7a7a7a7a-0000-4000-8000-000000000001';
reset role;

do $$ declare li learning.interactions; t text; c text; begin
  select * into li from learning.interactions where track = 'sales' and sold_amount = 12400;
  if li.learning_id is null then raise exception 'not exported on completion'; end if;
  if li.region <> '850' or li.month <> '2026-12-01' then raise exception 'region/month not coarsened: % %', li.region, li.month; end if;
  select string_agg(text, ' | ' order by seq) into t from learning.transcript where learning_id = li.learning_id;
  raise notice 'REDACTED: %', t;
  if t ~* '(karen|alvarez|tom\M|melissa|ortiz|480|0142|mail\.com|4120|85016|4111|pilot co)' then raise exception 'PII leaked: %', t; end if;
  if t ~* 'channel five' then raise exception 'background (TV) line exported to training: %', t; end if;
  if t !~ '36000 BTU unit is 14 years old' or t !~ '\$12,400' or t !~ '16 SEER2' then raise exception 'useful data lost: %', t; end if;
  select value::text into c from learning.checklist where learning_id = li.learning_id and item_id = 'k_concern';
  if c ~* '(karen|0142)' then raise exception 'checklist PII leaked: %', c; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'learning' and column_name in ('name','phone','email','address','customer_id','external_job_id','postal_code')) then raise exception 'identity column in learning store'; end if;
end $$;
-- correcting a line: the employee who owns the visit or their leader may, another pod's tech may not
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin
  begin perform set_segment_relevance((select id from transcript_segments where client_ref = 'f1'), 'background'); raise exception 'other pod changed relevance';
  exception when insufficient_privilege then null; when others then if sqlerrm = 'other pod changed relevance' then raise; end if; end;
end $$;
reset role;
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
select set_segment_relevance((select id from transcript_segments where client_ref = 'f4'), 'conversation');
reset role;
do $$ begin
  if (select relevance || '/' || relevance_by from transcript_segments where client_ref = 'f4') <> 'conversation/leader' then raise exception 'leader correction not saved'; end if;
  if (select relevance from transcript_segments where client_ref = 'f1') <> 'conversation' then raise exception 'other pod correction went through'; end if;
  if not exists (select 1 from jsonb_array_elements(interaction_bundle('7a7a7a7a-0000-4000-8000-000000000001')->'transcript') x where x ? 'relevance') then raise exception 'bundle lacks relevance'; end if;
end $$;
-- company switches AI learning off: no new exports
update tenants set ai_tenant_coach = false, ai_shared_learning = false where slug = 'pilot';
do $$ begin if learning.export_interaction('7a7a7a7a-0000-4000-8000-000000000001') is not null then raise exception 'exported without permission'; end if; end $$;
select 'ALL LEARNING TESTS PASSED';
