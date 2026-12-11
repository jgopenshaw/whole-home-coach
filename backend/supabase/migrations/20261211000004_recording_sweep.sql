-- Whole-Home Coach: recordings never get stuck (pilot readiness, 2026-12-11)
-- The recording function joins and transcribes audio in the background of one request. A long call can hit
-- the function's time limit, a phone can be lost before it sends "finish", or the transcription service can
-- fail. A sweep (functions/recording ?action=sweep, every 10 minutes from GitHub Actions) finds these and
-- retries or closes them. These columns let it see how long a recording has been in its status and how many
-- times it was tried.

alter table public.recordings
  add column if not exists status_at timestamptz not null default now(),   -- when status last changed
  add column if not exists attempts  integer     not null default 0,       -- transcription runs started
  add column if not exists last_chunk_at timestamptz;                      -- newest audio piece received

create or replace function private.recording_status_at() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then new.status_at := now(); end if;
  return new;
end $$;
drop trigger if exists status_at on public.recordings;
create trigger status_at before insert or update on public.recordings for each row execute function private.recording_status_at();

create or replace function private.chunk_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.recordings set last_chunk_at = now() where id = new.recording_id;
  return new;
end $$;
drop trigger if exists touch on public.audio_chunks;
create trigger touch after insert or update on public.audio_chunks for each row execute function private.chunk_touch();

create index if not exists recordings_open_idx on public.recordings (status, status_at)
  where status in ('recording', 'uploading', 'processing', 'failed');

-- What the sweep looks at: every recording not yet done, with its pieces received and its age (service role only).
create or replace function public.recordings_to_sweep() returns table (
  id uuid, tenant_id uuid, interaction_id uuid, status text, status_at timestamptz, started_at timestamptz,
  last_chunk_at timestamptz, chunks_expected int, chunks_received int, attempts int, error text)
language sql stable security definer set search_path = public as $$
  select r.id, r.tenant_id, r.interaction_id, r.status, r.status_at, r.started_at, r.last_chunk_at,
         r.chunks_expected, r.chunks_received, r.attempts, r.error
    from public.recordings r
   where r.status in ('recording', 'uploading', 'processing', 'failed')
     and r.started_at > now() - interval '30 days'
   order by r.status_at
   limit 500
$$;
revoke all on function public.recordings_to_sweep() from public, anon, authenticated;
grant execute on function public.recordings_to_sweep() to service_role;
