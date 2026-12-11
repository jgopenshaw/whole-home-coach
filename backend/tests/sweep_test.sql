-- Upgrade 5: the recording sweep. Run after rls_test.sql (uses its companies, pod and visit v-1).
-- Checks: status_at follows status changes, last_chunk_at follows new audio pieces, and only the service role
-- (the scheduled sweep) can list unfinished recordings. A tech, a leader or a stranger cannot: the list covers every company.
\set ON_ERROR_STOP 1

-- a recording in each company (as the database owner: the setup, not what is tested)
insert into recordings (id, tenant_id, interaction_id, member_id, client_ref, source, status, started_at)
  select '99999999-0000-0000-0000-0000000000a1', tenant_id, id, member_id, 'sweep-1', 'native_android', 'recording', now() - interval '8 hours'
    from interactions where client_ref = 'v-1';
insert into interactions (id, tenant_id, member_id, client_ref, track, kind)
  select '88888888-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', id, 'v-other', 'sales', 'sales_consult'
    from members where email = 'admin@other.com';
insert into recordings (id, tenant_id, interaction_id, member_id, client_ref, source, status)
  select '99999999-0000-0000-0000-0000000000b1', '22222222-0000-0000-0000-000000000002', '88888888-0000-0000-0000-000000000002', id, 'sweep-2', 'web', 'processing'
    from members where email = 'admin@other.com';
insert into recordings (id, tenant_id, interaction_id, member_id, client_ref, source, status)
  select '99999999-0000-0000-0000-0000000000c1', tenant_id, id, member_id, 'sweep-done', 'web', 'transcribed' from interactions where client_ref = 'v-1';

-- status_at is set on insert and moves only when the status changes
update recordings set status_at = now() - interval '3 hours' where id = '99999999-0000-0000-0000-0000000000a1';
update recordings set error = 'note' where id = '99999999-0000-0000-0000-0000000000a1';
do $$ begin if (select status_at from recordings where id = '99999999-0000-0000-0000-0000000000a1') > now() - interval '2 hours'
  then raise exception 'status_at moved without a status change'; end if; end $$;
update recordings set status = 'uploading' where id = '99999999-0000-0000-0000-0000000000a1';
do $$ begin if (select status_at from recordings where id = '99999999-0000-0000-0000-0000000000a1') < now() - interval '1 minute'
  then raise exception 'status_at not set on status change'; end if; end $$;

-- a new audio piece sets last_chunk_at; attempts starts at 0
do $$ begin if (select last_chunk_at from recordings where id = '99999999-0000-0000-0000-0000000000a1') is not null then raise exception 'last_chunk_at should start empty'; end if;
  if (select attempts from recordings where id = '99999999-0000-0000-0000-0000000000a1') <> 0 then raise exception 'attempts should start at 0'; end if; end $$;
insert into audio_chunks (recording_id, seq, tenant_id, storage_path, bytes, sha256)
  select id, 0, tenant_id, 'x/0.aac', 10, 'h' from recordings where id = '99999999-0000-0000-0000-0000000000a1';
do $$ begin if (select last_chunk_at from recordings where id = '99999999-0000-0000-0000-0000000000a1') is null then raise exception 'last_chunk_at not set by a new piece'; end if; end $$;

-- only the service role can list unfinished recordings
set role service_role;
do $$ declare n int; begin
  select count(*) into n from recordings_to_sweep() where id in ('99999999-0000-0000-0000-0000000000a1', '99999999-0000-0000-0000-0000000000b1');
  if n <> 2 then raise exception 'sweep should see unfinished recordings in every company, saw %', n; end if;
  if exists (select 1 from recordings_to_sweep() where id = '99999999-0000-0000-0000-0000000000c1') then raise exception 'sweep listed a finished recording'; end if;
  if (select chunks_received from recordings_to_sweep() where id = '99999999-0000-0000-0000-0000000000a1') is null then raise exception 'chunks_received missing'; end if;
end $$;
reset role;

set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';   -- Tech A
do $$ begin perform recordings_to_sweep(); raise exception 'LEAK: a tech can list recordings to sweep';
exception when insufficient_privilege then null; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';                           -- Lead A
do $$ begin perform recordings_to_sweep(); raise exception 'LEAK: a pod leader can list recordings to sweep';
exception when insufficient_privilege then null; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';                           -- admin of the other company
do $$ begin perform recordings_to_sweep(); raise exception 'LEAK: an admin can list recordings to sweep (every company)';
exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin perform recordings_to_sweep(); raise exception 'LEAK: anyone can list recordings to sweep';
exception when insufficient_privilege then null; end $$;
reset role;

-- the new columns do not open recordings across companies: Tech A still sees only their company's
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin if exists (select 1 from recordings where id = '99999999-0000-0000-0000-0000000000b1') then raise exception 'LEAK: other company recording visible'; end if; end $$;
reset role;

select 'ALL SWEEP TESTS PASSED';
