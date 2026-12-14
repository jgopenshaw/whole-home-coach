-- Upgrade 13: "Finish visit and copy notes" is saved as status 'copied'. Run after rls_test.sql.
-- The tech saves it on their own visit; another company cannot see it; a made-up status is still refused.
\set ON_ERROR_STOP 1
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';   -- Tech A, company 1
insert into integration_syncs (interaction_id, system, status, request)
  select id, 'job_notes', 'copied', '{"notes":"Equipment: AC + gas furnace","outcome":"Follow-up scheduled"}' from interactions where client_ref='v-1';
do $$ begin
  if not exists (select 1 from integration_syncs where system='job_notes' and status='copied' and tenant_id='11111111-0000-0000-0000-000000000001')
    then raise exception 'copied job notes not saved for the tech''s own company'; end if;
  begin insert into integration_syncs (interaction_id, system, status) select id,'job_notes','pretend' from interactions where client_ref='v-1';
    raise exception 'a made-up status was accepted';
  exception when check_violation then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';   -- admin of company 2
do $$ begin
  if exists (select 1 from integration_syncs where system='job_notes') then raise exception 'LEAK: company 2 sees company 1 job notes'; end if;
end $$;
reset role;
select 'ALL JOB NOTES TESTS PASSED';
