-- Upgrade 10: the live link's Realtime channel is private to each company. Run after rls_test.sql.
-- Supabase lets a person join / receive on a private channel only if a select rule on realtime.messages passes
-- with realtime.topic() = the channel name, and send only if an insert rule passes. Checked here for:
-- a tech and a pod leader of the company (allowed), another company's admin, a signed-out visitor, a wrong prefix.
\set ON_ERROR_STOP 1
insert into realtime.messages (topic, extension, event) values
  ('whlive:11111111-0000-0000-0000-000000000001:abc', 'broadcast', 'm'),
  ('whlive:22222222-0000-0000-0000-000000000002:abc', 'broadcast', 'm');

create function pg_temp.can_receive(t text) returns boolean language plpgsql as $$
begin perform set_config('realtime.topic', t, true); return exists (select 1 from realtime.messages where topic = t); end $$;
create function pg_temp.can_send(t text) returns boolean language plpgsql as $$
begin perform set_config('realtime.topic', t, true);
  insert into realtime.messages (topic, extension, event) values (t, 'broadcast', 'm'); return true;
exception when insufficient_privilege then return false; end $$;

set role authenticated;
-- Tech A (company 1): own company's channel yes, the other company's no
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if not pg_temp.can_receive('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'tech cannot join own company channel'; end if;
  if not pg_temp.can_send('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'tech cannot send on own company channel'; end if;
  if pg_temp.can_receive('whlive:22222222-0000-0000-0000-000000000002:abc') then raise exception 'LEAK: tech joined another company channel'; end if;
  if pg_temp.can_send('whlive:22222222-0000-0000-0000-000000000002:abc') then raise exception 'LEAK: tech sent on another company channel'; end if;
  if pg_temp.can_receive('podlive-abc') or pg_temp.can_send('other:11111111-0000-0000-0000-000000000001:abc') then raise exception 'LEAK: channel outside whlive: allowed'; end if;
end $$;
-- Lead A (company 1): yes
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if not pg_temp.can_receive('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'leader cannot join own company channel'; end if;
end $$;
-- admin of company 2: company 1 no, own yes
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if pg_temp.can_receive('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'LEAK: other company admin joined company 1 channel'; end if;
  if pg_temp.can_send('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'LEAK: other company admin sent on company 1 channel'; end if;
  if not pg_temp.can_receive('whlive:22222222-0000-0000-0000-000000000002:abc') then raise exception 'admin cannot join own company channel'; end if;
end $$;
-- signed in but not a member of any company (the user id is not on a Team page): no
set request.jwt.sub = '00000000-0000-0000-0000-00000000dead';
do $$ begin
  if pg_temp.can_receive('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'LEAK: non-member joined a company channel'; end if;
end $$;
reset role;
-- signed out (public anon key): no
set role anon;
do $$ begin
  if pg_temp.can_receive('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'LEAK: signed-out visitor joined a company channel'; end if;
  if pg_temp.can_send('whlive:11111111-0000-0000-0000-000000000001:abc') then raise exception 'LEAK: signed-out visitor sent on a company channel'; end if;
end $$;
reset role;
select 'ALL REALTIME TESTS PASSED';
