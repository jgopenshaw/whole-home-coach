-- Run on a scratch database after the migration (see tests/README). Fails loudly on any leak.
\set ON_ERROR_STOP 1
begin;
insert into tenants (id,name,slug,states) values ('11111111-0000-0000-0000-000000000001','Pilot Co','pilot',array['AZ']),('22222222-0000-0000-0000-000000000002','Other Co','other',array['CA']);
insert into teams (id,tenant_id,name) values ('aaaaaaaa-0000-0000-0000-00000000000a','11111111-0000-0000-0000-000000000001','Pod A'),('bbbbbbbb-0000-0000-0000-00000000000b','11111111-0000-0000-0000-000000000001','Pod B');
insert into members (tenant_id,team_id,email,full_name,role) values
 ('11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','lead.a@x.com','Lead A','lead'),
 ('11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-00000000000a','Tech.A@x.com','Tech A','sales'),
 ('11111111-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-00000000000b','tech.b@x.com','Tech B','tech'),
 ('22222222-0000-0000-0000-000000000002',null,'admin@other.com','Other Admin','admin');
-- sign-ups link to member rows by email
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1','lead.a@x.com'),('00000000-0000-0000-0000-0000000000a2','tech.a@x.com'),
 ('00000000-0000-0000-0000-0000000000b2','tech.b@x.com'),('00000000-0000-0000-0000-0000000000c1','admin@other.com'),('00000000-0000-0000-0000-0000000000d1','stranger@x.com');
do $$ begin if (select count(*) from members where user_id is not null) <> 4 then raise exception 'link_member failed'; end if; end $$;
commit;

-- Tech A runs a visit
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (client_ref, track, kind, tenant_id, member_id) values ('v-1','sales','sales_consult','22222222-0000-0000-0000-000000000002', gen_random_uuid());
do $$ declare i interactions; begin
  select * into i from interactions where client_ref='v-1';
  if i.tenant_id <> '11111111-0000-0000-0000-000000000001' then raise exception 'tenant not forced'; end if;
  if i.team_id <> 'aaaaaaaa-0000-0000-0000-00000000000a' then raise exception 'team not filled'; end if;
end $$;
insert into consent_events (interaction_id, decision, method, parties, all_parties, state, all_party_state, tenant_id)
  select id,'granted','verbal_on_recording','{Karen}',true,'AZ',false,'22222222-0000-0000-0000-000000000002' from interactions where client_ref='v-1';
insert into transcript_segments (interaction_id, source, start_ms, end_ms, text, client_ref) select id,'device_live',0,1200,'Hi, thanks for having me','d1' from interactions where client_ref='v-1';
insert into step_events (interaction_id, step_id, event, client_ref) select id,'trust','entered','e1' from interactions where client_ref='v-1';
insert into checklist_results (interaction_id, step_id, item_id, value, passed) select id,'s1','i1','true',true from interactions where client_ref='v-1';
-- retry of the same rows is a no-op, not an error (offline queue)
insert into step_events (interaction_id, step_id, event, client_ref) select id,'trust','entered','e1' from interactions where client_ref='v-1' on conflict do nothing;
do $$ begin if (select tenant_id from consent_events limit 1) <> '11111111-0000-0000-0000-000000000001' then raise exception 'child tenant not forced'; end if; end $$;
-- consent cannot be edited
update consent_events set decision='declined';
do $$ begin if (select decision from consent_events limit 1) <> 'granted' then raise exception 'consent was edited'; end if; end $$;
select 'bundle keys: ' || (select string_agg(k, ',') from jsonb_object_keys(interaction_bundle((select id from interactions where client_ref='v-1'))) k);
select 'bundle transcript: ' || (interaction_bundle((select id from interactions where client_ref='v-1'))->'transcript')::text;

-- Tech B (other pod) sees nothing of it
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin if (select count(*) from interactions) <> 0 or (select count(*) from transcript_segments) <> 0 then raise exception 'tech B sees pod A'; end if; end $$;
-- Lead A sees it and can coach
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin if (select count(*) from interaction_list) <> 1 then raise exception 'lead cannot see pod visit'; end if; end $$;
insert into coach_events (interaction_id, kind, actor, text) select id,'leader_message','leader','Slow down on discovery' from interactions;
insert into scores (interaction_id, scorecard, total, max, scored_by) select id,'sales_100',82,100,'leader' from interactions;
do $$ begin if (select count(*) from events) < 4 then raise exception 'events not emitted'; end if; end $$;
-- Lead A adds a tech to their own pod, but cannot add an admin
insert into members (team_id,email,full_name,role) values ('aaaaaaaa-0000-0000-0000-00000000000a','new.tech@x.com','New Tech','tech');
do $$ begin
  begin insert into members (team_id,email,full_name,role) values ('aaaaaaaa-0000-0000-0000-00000000000a','evil@x.com','Evil','admin'); raise exception 'lead made an admin';
  exception when insufficient_privilege then null; end;
end $$;
-- Lead A publishes a process for their pod; tech A (same pod) gets it as active
select 'published v' || (publish_process('tpl-1','sales','Consult v1','{"steps":[]}'::jsonb)).version;
select 'published v' || (publish_process('tpl-1','sales','Consult v2','{"steps":[1]}'::jsonb)).version;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin if (select count(*) from process_versions where is_active and track='sales') <> 1 then raise exception 'active version'; end if;
  begin perform publish_process('x','tech','x','{}'::jsonb); raise exception 'tech published'; exception when raise_exception then if sqlerrm not like 'only leaders%' then raise; end if; end; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
-- Other company admin sees nothing
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if (select count(*) from interactions)+(select count(*) from consent_events)+(select count(*) from events)+(select count(*) from members where tenant_id<>'22222222-0000-0000-0000-000000000002') <> 0 then raise exception 'cross-tenant leak'; end if; end $$;
-- Stranger (signed up, no member row) sees nothing and cannot write
set request.jwt.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin
  if (select count(*) from tenants)+(select count(*) from members) <> 0 then raise exception 'stranger sees data'; end if;
  begin insert into interactions (client_ref, track) values ('x','tech'); raise exception 'stranger wrote';
  exception when raise_exception then if sqlerrm not like 'not a member%' then raise; end if; end;
end $$;
-- upload token hash is hidden
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into recordings (id, interaction_id, member_id, client_ref, source) select '99999999-0000-0000-0000-000000000099', id, member_id, 'r-1', 'native_ios' from interactions where client_ref='v-1';
reset role; insert into recording_secrets values ('99999999-0000-0000-0000-000000000099', 'h'); set role authenticated;
do $$ begin if (select count(*) from recording_secrets) <> 0 then raise exception 'secret readable'; end if; end $$;
reset role;
select 'ALL RLS TESTS PASSED';
