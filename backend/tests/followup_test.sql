-- Upgrade 15: post-call summaries. Run after rls_test.sql (same scratch database).
-- Which visits are due, who reads them, who may mark the follow-up sent, nobody signed in writes AI rows,
-- and summaries never reach the AI learning store.
\set ON_ERROR_STOP 1
-- Tech A finishes a visit; it is due for a summary 5 minutes later
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, ended_at) values ('f0000000-0000-4000-8000-000000000001', 'fu-1', 'tech', 'completed', now() - interval '20 minutes');
insert into interactions (id, client_ref, track, status, ended_at) values ('f0000000-0000-4000-8000-000000000002', 'fu-2', 'tech', 'completed', now() - interval '1 minute');
insert into interactions (id, client_ref, track, status) values ('f0000000-0000-4000-8000-000000000003', 'fu-3', 'tech', 'in_progress');
-- the list is for the server only
do $$ begin perform public.followup_due(4); raise exception 'LEAK: followup_due callable by a user'; exception when insufficient_privilege then null; end $$;
-- a tech cannot write or forge an AI summary
do $$ begin
  insert into insights (interaction_id, kind, source, payload) values ('f0000000-0000-4000-8000-000000000001', 'summary', 'ai', '{"headline":"forged"}');
  raise exception 'LEAK: a tech wrote an AI summary';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ declare ids uuid[]; begin
  select array_agg(interaction_id) into ids from public.followup_due(20);
  if not 'f0000000-0000-4000-8000-000000000001' = any(ids) then raise exception 'finished visit not due'; end if;
  if 'f0000000-0000-4000-8000-000000000002' = any(ids) then raise exception 'visit due before 5 minutes'; end if;
  if 'f0000000-0000-4000-8000-000000000003' = any(ids) then raise exception 'unfinished visit due'; end if;
end $$;
-- the server writes the summary: no longer due
insert into insights (interaction_id, tenant_id, kind, source, payload) select id, tenant_id, 'summary', 'ai', '{"headline":"Weak capacitor; thinking it over","zz":"ZEBRA-SUMMARY-91"}' from interactions where client_ref = 'fu-1';
insert into insights (interaction_id, tenant_id, kind, source, payload) select id, tenant_id, 'communication', 'ai', '{"purpose":"followup","status":"draft","text":"Hi Karen, thanks for having me out today. ZEBRA-TEXT-91"}' from interactions where client_ref = 'fu-1';
-- three failed tries: the sweep gives up
insert into model_runs (tenant_id, interaction_id, task, model, ok) select tenant_id, id, 'post_call_summary', 'm', false from interactions, generate_series(1,3) where client_ref = 'fu-2';
update interactions set ended_at = now() - interval '1 hour' where client_ref = 'fu-2';
do $$ begin
  if exists (select 1 from public.followup_due(20) where interaction_id in ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002')) then raise exception 'summarized or failed visit still due'; end if;
end $$;
-- the tech marks the follow-up sent, with their edit
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ declare p jsonb; begin
  p := public.mark_followup_sent('f0000000-0000-4000-8000-000000000001', 'text', 'Hi Karen, thanks for having me out today. See you Tuesday.');
  if p->>'status' <> 'sent' or p->>'channel' <> 'text' or (p->>'edited')::boolean is not true or p->>'sent_text' !~ 'Tuesday' then raise exception 'follow-up not marked sent: %', p; end if;
  begin perform public.mark_followup_sent('f0000000-0000-4000-8000-000000000001', 'carrier pigeon'); raise exception 'odd channel accepted';
  exception when invalid_parameter_value then null; end;
end $$;
-- the tech cannot rewrite the AI summary itself
-- (row level security gives the tech no update on insights; the guard trigger would also refuse an AI row)
update insights set payload = '{"headline":"rewritten"}' where interaction_id = 'f0000000-0000-4000-8000-000000000001' and kind = 'summary';
reset role;
do $$ begin if (select payload->>'headline' from insights where interaction_id = 'f0000000-0000-4000-8000-000000000001' and kind = 'summary') = 'rewritten' then raise exception 'LEAK: tech rewrote summary'; end if;
  if not exists (select 1 from events where type = 'followup.sent' and interaction_id = 'f0000000-0000-4000-8000-000000000001') then raise exception 'sent event not logged'; end if; end $$;
-- the pod's leader reads it and may mark it sent; the other pod's tech and the other company do not see it
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin if (select count(*) from insights where interaction_id = 'f0000000-0000-4000-8000-000000000001') <> 2 then raise exception 'leader cannot read summary'; end if;
  perform public.mark_followup_sent('f0000000-0000-4000-8000-000000000001', 'copied'); end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin perform public.mark_followup_sent('f0000000-0000-4000-8000-000000000001', 'text'); raise exception 'LEAK: other pod marked follow-up'; exception when insufficient_privilege then null; end $$;
do $$ begin if (select count(*) from insights where interaction_id = 'f0000000-0000-4000-8000-000000000001') <> 0 then raise exception 'LEAK: other pod reads summary'; end if; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (select count(*) from insights where interaction_id = 'f0000000-0000-4000-8000-000000000001') <> 0 then raise exception 'LEAK: other company reads summary'; end if;
  perform public.mark_followup_sent('f0000000-0000-4000-8000-000000000001', 'text'); raise exception 'LEAK: other company marked follow-up';
exception when insufficient_privilege then null; end $$;
reset role;
-- summaries never reach the AI learning store: export the visit with learning switched on, then look everywhere
update tenants set ai_tenant_coach = true, ai_shared_learning = true where slug = 'pilot';
select learning.export_interaction('f0000000-0000-4000-8000-000000000001') is not null as exported \gset
do $$ declare r record; hit boolean; begin
  for r in select table_name, column_name from information_schema.columns where table_schema = 'learning' and data_type in ('text', 'jsonb', 'json', 'character varying', 'ARRAY') loop
    execute format('select exists (select 1 from learning.%I where %I::text ~ %L)', r.table_name, r.column_name, 'ZEBRA') into hit;
    if hit then raise exception 'LEAK: summary or follow-up text in learning.%.%', r.table_name, r.column_name; end if;
  end loop;
end $$;
update tenants set ai_tenant_coach = false, ai_shared_learning = false where slug = 'pilot';
select 'ALL FOLLOWUP TESTS PASSED';
-- Part 20: outside AI off for a company
do $$ begin if not (select outside_ai from tenants where slug = 'pilot') then raise exception 'outside_ai should default to true'; end if; end $$;
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, ended_at) values ('f0000000-0000-4000-8000-000000000009', 'fu-9', 'tech', 'completed', now() - interval '20 minutes');
reset role;
do $$ begin if not exists (select 1 from public.followup_due(20) where interaction_id = 'f0000000-0000-4000-8000-000000000009') then raise exception 'visit should be due'; end if; end $$;
update tenants set outside_ai = false where slug = 'pilot';
do $$ begin if exists (select 1 from public.followup_due(20) where interaction_id = 'f0000000-0000-4000-8000-000000000009') then raise exception 'LEAK: sweep still picks a company with outside AI off'; end if; end $$;
-- a company admin cannot switch it back on from the app
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  update tenants set outside_ai = false where id = private.my_tenant();
  raise exception 'LEAK: a company admin changed outside_ai';
exception when insufficient_privilege then null; end $$;
do $$ begin update tenants set name = name where id = private.my_tenant(); end $$;   -- other settings still work
reset role;
update tenants set outside_ai = true where slug = 'pilot';
select 'ALL OUTSIDE AI TESTS PASSED';
