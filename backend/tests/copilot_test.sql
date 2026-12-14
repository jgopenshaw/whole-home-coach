-- Upgrade 19: coach drafts with leader approval. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
-- a visit in Pod A where Tech A asked and Lead A typed the answer (before the copilot)
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, started_at) values
  ('cc000000-0000-0000-0000-000000000001', 'cp-1', 'sales', 'in_progress', now() - interval '1 hour');
insert into coach_events (interaction_id, kind, actor, text, at, client_ref) values
  ('cc000000-0000-0000-0000-000000000001', 'question', 'employee', 'They want to think about it. What do I say?', now() - interval '50 minutes', 'q1'),
  ('cc000000-0000-0000-0000-000000000001', 'leader_message', 'leader', 'Ask what part they want to think over. Usually it is the price, so go back to what matters to them.', now() - interval '49 minutes', 'a1');
-- a visit in Pod B (Tech B), for the own-pod rule
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
insert into interactions (id, client_ref, track, status, started_at) values ('cc000000-0000-0000-0000-000000000002', 'cp-2', 'tech', 'in_progress', now());
reset role;
with t as (insert into process_templates (tenant_id, track, name) values ('11111111-0000-0000-0000-000000000001', 'sales', 'Sales') returning id)
insert into process_versions (tenant_id, template_id, track, version, definition, is_active)
select '11111111-0000-0000-0000-000000000001', t.id, 'sales', 1, '{"name":"Sales v1","steps":[{"title":"Present options","goal":"Show three options"}]}', true from t;

do $$ declare c jsonb; begin
  -- the copilot function reads the leader's context with the service key
  c := public.copilot_context('00000000-0000-0000-0000-0000000000a1', 'cc000000-0000-0000-0000-000000000001', null);
  if c->'leader'->>'name' <> 'Lead A' or c->>'track' <> 'sales' then raise exception 'context wrong: %', c; end if;
  if c->'process'->>'name' <> 'Sales v1' then raise exception 'process missing: %', c->'process'; end if;
  if c->'examples'->'replies'->0->>'a' not like 'Ask what part%' then raise exception 'typed reply not used as an example: %', c->'examples'; end if;
  -- a pod lead gets no draft for a visit in another pod
  if public.copilot_context('00000000-0000-0000-0000-0000000000a1', 'cc000000-0000-0000-0000-000000000002', null) is not null then raise exception 'LEAK: lead drafted for another pod'; end if;
  -- a tech gets no context; a pod lead gets none for another company's visit
  if public.copilot_context('00000000-0000-0000-0000-0000000000a2', null, null) is not null then raise exception 'tech got copilot context'; end if;
  if public.copilot_context('00000000-0000-0000-0000-0000000000c1', 'cc000000-0000-0000-0000-000000000001', null)->'interaction' <> 'null'::jsonb
    then raise exception 'other company sees the visit'; end if;
end $$;

-- drafts as the function writes them
insert into copilot_drafts (id, tenant_id, team_id, leader_id, interaction_id, question, topic, draft) values
  ('cd000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a',
   (select id from members where email = 'lead.a@x.com'), 'cc000000-0000-0000-0000-000000000001', 'Can I give 10% off?', 'discount', 'Not today. Lead with the value of option 2.'),
  ('cd000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a',
   (select id from members where email = 'lead.a@x.com'), 'cc000000-0000-0000-0000-000000000001', 'Do we warranty the coil?', 'technical', 'Yes, 10 years parts.'),
  ('cd000000-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a',
   (select id from members where email = 'lead.a@x.com'), null, 'Next slot?', 'scheduling', 'Tomorrow at 8.');

-- the leader decides
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare r jsonb; c jsonb; s jsonb; begin
  r := public.copilot_record('cd000000-0000-0000-0000-000000000001', 'sent', 'Not today. Lead with the value of option 2.', 0);
  if r->>'status' <> 'sent' then raise exception 'unchanged send should be sent: %', r; end if;
  r := public.copilot_record('cd000000-0000-0000-0000-000000000002', 'sent', 'Yes. 10 years parts, 1 year labor. Say it plainly.', 0.4);
  if r->>'status' <> 'edited' then raise exception 'changed send should count as edited: %', r; end if;
  r := public.copilot_record('cd000000-0000-0000-0000-000000000003', 'dismissed');
  r := public.copilot_record('cd000000-0000-0000-0000-000000000001', 'dismissed');
  if not (r->>'already')::boolean then raise exception 'a decision was changed twice'; end if;
  if (select count(*) from copilot_drafts) <> 3 then raise exception 'leader cannot read own drafts'; end if;
  s := public.copilot_stats(30);
  if (s->>'sent')::int <> 1 or (s->>'edited')::int <> 1 or (s->>'dismissed')::int <> 1 then raise exception 'stats wrong: %', s; end if;
end $$;
reset role;
do $$ declare c jsonb; begin
  c := public.copilot_context('00000000-0000-0000-0000-0000000000a1', null, 'sales');
  if c->'examples'->'edits'->0->>'final' not like 'Yes. 10 years%' then raise exception 'edit not learned: %', c->'examples'->'edits'; end if;
  if c->'examples'->'replies'->0->>'a' not like 'Yes. 10 years%' then raise exception 'latest reply not first: %', c->'examples'->'replies'; end if;
  if (select edit_ratio from copilot_drafts where id = 'cd000000-0000-0000-0000-000000000002') <> 0.4::real then raise exception 'edit ratio lost'; end if;
end $$;

-- nobody else reads or decides the leader's drafts
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if (select count(*) from copilot_drafts) <> 0 then raise exception 'tech reads drafts'; end if;
  if (public.copilot_stats(30)->>'drafts')::int <> 0 then raise exception 'tech reads stats'; end if;
  begin perform public.copilot_record('cd000000-0000-0000-0000-000000000002', 'dismissed'); raise exception 'tech decided a draft';
  exception when raise_exception then if sqlerrm <> 'not allowed' then raise; end if; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (select count(*) from copilot_drafts) <> 0 then raise exception 'other company reads drafts'; end if; end $$;
do $$ begin perform public.copilot_context('00000000-0000-0000-0000-0000000000a1', null, null); raise exception 'app user called copilot_context';
exception when insufficient_privilege then null; end $$;
reset role;
-- the shared learning store never gets copilot drafts: export the visit with learning on and search everything
update copilot_drafts set draft = 'ZEBRA-DRAFT-19', final_text = 'ZEBRA-FINAL-19' where id = 'cd000000-0000-0000-0000-000000000003';
update interactions set status = 'completed', ended_at = now() where id = 'cc000000-0000-0000-0000-000000000001';
update tenants set ai_tenant_coach = true, ai_shared_learning = true where slug = 'pilot';
select learning.export_interaction('cc000000-0000-0000-0000-000000000001') is not null as exported \gset
do $$ declare r record; hit boolean; begin
  for r in select table_name, column_name from information_schema.columns where table_schema = 'learning' and data_type in ('text', 'jsonb', 'json', 'character varying', 'ARRAY') loop
    execute format('select exists (select 1 from learning.%I where %I::text ~ %L)', r.table_name, r.column_name, 'ZEBRA-(DRAFT|FINAL)') into hit;
    if hit then raise exception 'LEAK: copilot draft text in learning.%.%', r.table_name, r.column_name; end if;
  end loop;
end $$;
update tenants set ai_tenant_coach = false, ai_shared_learning = false where slug = 'pilot';
-- the shared learning store never gets copilot drafts
do $$ begin if exists (select 1 from information_schema.tables where table_schema = 'learning' and table_name ilike '%copilot%') then raise exception 'copilot in learning store'; end if; end $$;
select 'ALL COPILOT TESTS PASSED';
