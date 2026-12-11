-- Stand-ins for the parts of Supabase the migrations expect (roles, auth.uid()), for testing on plain Postgres.
do $$ begin if not exists (select 1 from pg_roles where rolname=$q$anon$q$) then create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; end if; end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon, service_role;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
-- Realtime stand-in (migration 0007): Supabase checks a private channel by running the rules on realtime.messages
-- with realtime.topic() set to the channel name; here the test sets it with  set realtime.topic = '...'.
create schema realtime;
create table realtime.messages (id bigserial primary key, topic text not null, extension text not null, event text, payload jsonb, private boolean default true, inserted_at timestamptz default now());
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
grant usage on schema realtime to authenticated, anon;
grant select, insert on realtime.messages to authenticated, anon;
grant usage on sequence realtime.messages_id_seq to authenticated, anon;
grant execute on function realtime.topic() to authenticated, anon;
