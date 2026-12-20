-- Whole-Home Coach: practice mode (upgrade 27). A rep or tech practises discovery questions against a scenario card
-- (the AI or the scripted homeowner plays it). One row per finished practice run: the card, the buyer type practised,
-- the score and its six lines, the habit counts, and whether the hidden fact was found.
-- Numbers and fixed labels only: nothing anyone typed or said in practice is stored, and every text column takes only
-- its fixed list of values. Not part of the learning store (learning.*).
-- Read: the person, their pod leader, managers and admins of the company (private.can_coach). Write: the person, for
-- themselves; the company, pod and person come from the sign-in, never from the browser. No update or delete.

create table if not exists public.practice_runs (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  team_id        uuid references public.teams(id) on delete set null,
  member_id      uuid not null references public.members(id) on delete cascade,
  card           text not null check (card in ('A', 'B', 'C', 'D', 'E', 'F')),
  buyer          text not null check (buyer in ('neutral', 'driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged')),
  score          smallint not null check (score between 0 and 100),
  must_pts       smallint not null default 0 check (must_pts between 0 and 25),     -- must-asks for this buyer
  ladder_pts     smallint not null default 0 check (ladder_pts between 0 and 25),   -- dug three deep
  open_pts       smallint not null default 0 check (open_pts between 0 and 20),     -- open, neutral questions
  one_pts        smallint not null default 0 check (one_pts between 0 and 10),      -- one question, then stop
  curious_pts    smallint not null default 0 check (curious_pts between 0 and 10),  -- no move-ons or telling
  hidden_pts     smallint not null default 0 check (hidden_pts in (0, 10)),         -- found the hidden fact
  questions      smallint not null default 0 check (questions between 0 and 500),
  n_closed       smallint not null default 0 check (n_closed between 0 and 500),
  n_leading      smallint not null default 0 check (n_leading between 0 and 500),
  n_stacked      smallint not null default 0 check (n_stacked between 0 and 500),
  n_trailing_or  smallint not null default 0 check (n_trailing_or between 0 and 500),
  n_move_on      smallint not null default 0 check (n_move_on between 0 and 500),
  n_telling      smallint not null default 0 check (n_telling between 0 and 500),
  n_skipped_rung smallint not null default 0 check (n_skipped_rung between 0 and 500),
  ai             boolean not null default false,                                    -- the AI played the homeowner (else the script)
  created_at     timestamptz not null default now(),
  check (score = must_pts + ladder_pts + open_pts + one_pts + curious_pts + hidden_pts)
);
create index if not exists practice_runs_member on public.practice_runs (member_id, created_at desc);
create index if not exists practice_runs_tenant on public.practice_runs (tenant_id, created_at desc);
alter table public.practice_runs enable row level security;

-- the company, pod and person come from whoever is signed in
create or replace function private.fill_practice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.member_id := private.my_member();
  if new.member_id is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select tenant_id, team_id into new.tenant_id, new.team_id from members where id = new.member_id;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists fill_practice on public.practice_runs;
create trigger fill_practice before insert on public.practice_runs for each row execute function private.fill_practice();

drop policy if exists read on public.practice_runs;
drop policy if exists own_insert on public.practice_runs;
create policy read on public.practice_runs for select to authenticated
  using (member_id = private.my_member() or private.can_coach(member_id));
create policy own_insert on public.practice_runs for insert to authenticated
  with check (member_id = private.my_member());
grant select, insert on public.practice_runs to authenticated;
grant all on public.practice_runs to service_role;
