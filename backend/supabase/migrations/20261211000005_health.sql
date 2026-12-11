-- Whole-Home Coach: know when something breaks (pilot readiness, 2026-12-11)
-- Phones report their own problems (app errors, rows the database refused, recordings that stopped early) and
-- check in every few minutes (app version, phone model, what is still waiting to upload). A daily health
-- report (functions/health) puts it together with recordings that are stuck or failed.
-- Needs migration 0004 (recordings.status_at).

create table if not exists public.client_errors (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  member_id  uuid references public.members(id) on delete set null,
  kind       text not null,                 -- js_error, save_refused, recording_stopped, upload_refused, ...
  message    text not null,
  context    jsonb not null default '{}'::jsonb,   -- never customer data: ids, versions, error codes
  app_version text,
  at         timestamptz not null default now()
);
create index if not exists client_errors_recent on public.client_errors (tenant_id, at desc);

create table if not exists public.member_devices (
  member_id   uuid primary key references public.members(id) on delete cascade,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  app_version text,
  platform    text,                         -- android, ios, web
  model       text,                         -- e.g. "samsung SM-S921U"
  background_ok boolean,                    -- Android battery setup done (null = not Android)
  waiting     integer not null default 0,   -- updates waiting to send
  refused     integer not null default 0,   -- updates the database refused
  audio_waiting integer not null default 0, -- audio pieces waiting to upload
  audio_refused integer not null default 0, -- audio pieces the server refused
  last_seen   timestamptz not null default now()
);

-- tenant and member always come from the signed-in person, never from the phone's data
create or replace function private.fill_member_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.tenant_id := private.my_tenant();
    new.member_id := private.my_member();
  end if;
  return new;
end $$;
drop trigger if exists fill on public.client_errors;
create trigger fill before insert or update on public.client_errors for each row execute function private.fill_member_row();
drop trigger if exists fill on public.member_devices;
create trigger fill before insert or update on public.member_devices for each row execute function private.fill_member_row();

alter table public.client_errors enable row level security;
alter table public.member_devices enable row level security;
-- everyone writes their own; leaders read their company's (a pod leader: their own pod)
create policy own_insert on public.client_errors for insert to authenticated with check (tenant_id = private.my_tenant() and member_id = private.my_member());
create policy leaders_read on public.client_errors for select to authenticated using (
  tenant_id = private.my_tenant() and (private.sees_company() or (private.is_leader() and exists (
    select 1 from public.members m where m.id = client_errors.member_id and m.team_id = private.my_team()))));
create policy own_write on public.member_devices for all to authenticated
  using (member_id = private.my_member()) with check (tenant_id = private.my_tenant() and member_id = private.my_member());
create policy leaders_read on public.member_devices for select to authenticated using (
  tenant_id = private.my_tenant() and (private.sees_company() or (private.is_leader() and exists (
    select 1 from public.members m where m.id = member_devices.member_id and m.team_id = private.my_team()))));

-- The daily report, one JSON per company (service role only)
create or replace function public.health_report(p_hours int default 24) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(t.r order by t.name), '[]'::jsonb) from (
    select tn.name, jsonb_build_object(
      'company', tn.name,
      'visits', (select count(*) from interactions i where i.tenant_id = tn.id and i.started_at > now() - make_interval(hours => p_hours)),
      'visits_recorded', (select count(distinct r.interaction_id) from recordings r where r.tenant_id = tn.id and r.started_at > now() - make_interval(hours => p_hours)),
      'recordings', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) from (
          select r.status, count(*) n from recordings r where r.tenant_id = tn.id and r.started_at > now() - make_interval(hours => p_hours) group by r.status) s),
      'problems', (select coalesce(jsonb_agg(jsonb_build_object('recording', r.id, 'who', m.full_name, 'started', r.started_at, 'status', r.status,
              'since', r.status_at, 'pieces', r.chunks_received || coalesce('/' || r.chunks_expected, ''), 'error', r.error) order by r.started_at), '[]'::jsonb)
          from recordings r join members m on m.id = r.member_id
         where r.tenant_id = tn.id and r.started_at > now() - interval '7 days'
           and (r.status = 'failed' or (r.status in ('recording','uploading','processing') and r.status_at < now() - interval '2 hours'))),
      'phone_errors', (select coalesce(jsonb_agg(jsonb_build_object('who', m.full_name, 'kind', e.kind, 'n', e.n, 'last', e.last, 'example', e.msg) order by e.n desc), '[]'::jsonb)
          from (select member_id, kind, count(*) n, max(at) last, (array_agg(message order by at desc))[1] msg from client_errors
                 where tenant_id = tn.id and at > now() - make_interval(hours => p_hours) group by member_id, kind) e
          left join members m on m.id = e.member_id),
      'phones', (select coalesce(jsonb_agg(jsonb_build_object('who', m.full_name, 'role', m.role, 'last_seen', d.last_seen, 'app', d.app_version, 'model', d.model,
              'background_ok', d.background_ok, 'waiting', d.waiting, 'refused', d.refused, 'audio_waiting', d.audio_waiting, 'audio_refused', d.audio_refused) order by m.full_name), '[]'::jsonb)
          from members m left join member_devices d on d.member_id = m.id
         where m.tenant_id = tn.id and m.active and m.role in ('tech','sales','csr','agent'))
    ) r from tenants tn) t
$$;
revoke all on function public.health_report(int) from public, anon, authenticated;
grant execute on function public.health_report(int) to service_role;
