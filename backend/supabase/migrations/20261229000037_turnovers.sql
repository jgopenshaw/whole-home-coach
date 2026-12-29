-- Whole-Home Coach: turnovers and measures (0.53.0). Safe to run twice.
-- 1. One true thing to say about each person on the team, for whoever turns a job over to them.
-- 2. turnovers: one row for each job handed to someone else, with what they need to know. Customer data: it stays inside
--    the company and never reaches the learning store. Open to the sender, the next person and their leaders only.
-- 3. The next person's list, the console's Turnovers page, and the second visit.
-- 4. Visits a leader leaves out of the measures, and reviews and complaints added by hand.
-- 5. How visits are run: the measures.

-- ---------- 1. one true thing ----------
alter table public.members add column if not exists vouch text;
alter table public.members drop constraint if exists members_vouch_check;
alter table public.members add constraint members_vouch_check check (char_length(vouch) <= 160);
comment on column public.members.vouch is 'One true thing to say about this person when a job is turned over to them. Set with set_member_vouch.';

create or replace function private.guard_member_vouch() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if not private.is_server() and coalesce(private.my_role(), '') not in ('manager', 'admin')
     and new.vouch is distinct from (case when tg_op = 'UPDATE' then old.vouch end) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_member_vouch on public.members;
create trigger guard_member_vouch before insert or update on public.members
  for each row execute function private.guard_member_vouch();

create or replace function public.set_member_vouch(p_member uuid, p_text text) returns text
language plpgsql security definer set search_path = public, private as $$
declare t text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then raise exception 'managers and admins only' using errcode = '42501'; end if;
  if char_length(t) > 160 then raise exception 'keep it to 160 characters' using errcode = '22023'; end if;
  update members set vouch = t where id = p_member and tenant_id = private.my_tenant() and role in ('tech', 'sales');
  if not found then raise exception 'this person is not a technician or salesperson in your company' using errcode = '42501'; end if;
  return t;
end $$;
revoke all on function public.set_member_vouch(uuid, text) from public, anon;
grant execute on function public.set_member_vouch(uuid, text) to authenticated;

-- ---------- 2. the turnovers ----------
-- The phone writes a row through its save queue, so it also works with no signal. rev goes up each time the sender
-- changes who or when; an older copy that arrives late never undoes what the office did since.
create table if not exists public.turnovers (
  id             uuid primary key,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  interaction_id uuid not null references public.interactions(id) on delete cascade,
  customer_id    uuid references public.customers(id) on delete cascade,
  customer_ref   text,
  from_member    uuid not null references public.members(id) on delete cascade,
  from_team      uuid references public.teams(id) on delete set null,
  to_member      uuid references public.members(id) on delete set null,   -- null: a leader picks someone
  kind           text not null check (kind in ('sale', 'repair', 'test')),
  trade          text not null check (trade in ('hvac', 'plumbing', 'water', 'electrical', 'insulation')),
  day            date,
  part           text check (part in ('morning', 'afternoon', 'evening')),
  set_at         timestamptz,   -- when the sender set the time with the homeowner, by the phone's clock
  rev            int not null default 1,
  status         text not null default 'waiting' check (status in ('waiting', 'calendar', 'started', 'done', 'withdrawn', 'canceled')),
  doc            jsonb not null default '{}'::jsonb,
  result         jsonb,         -- what the next person added, for the sender
  next_visit     uuid references public.interactions(id) on delete set null,
  confirmed_at   timestamptz,
  confirmed_by   uuid references public.members(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists turnovers_tenant on public.turnovers (tenant_id, created_at desc);
create index if not exists turnovers_to on public.turnovers (to_member) where status in ('waiting', 'calendar', 'started');
create index if not exists turnovers_visit on public.turnovers (interaction_id);
create index if not exists turnovers_customer on public.turnovers (customer_id);
comment on table public.turnovers is 'Jobs handed to someone else, with the homeowner''s words (docs/DATA_PRIVACY.md). Customer data: never in the learning store.';

-- May this person take this job? The same rules the phone uses to list people (js/turnover-send.js).
create or replace function private.can_take(p_member uuid, p_tenant uuid, p_kind text, p_trade text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members m where m.id = p_member and m.tenant_id = p_tenant and m.active and (
    (p_kind = 'repair' and m.role = 'tech' and coalesce(m.trade, 'hvac') = p_trade)
    or (p_kind <> 'repair' and m.role = 'sales' and (p_trade = any (m.sell_trades) or (p_kind = 'sale' and cardinality(m.sell_trades) = 0)))))
$$;

create or replace function private.check_turnover(doc jsonb) returns void
language plpgsql immutable set search_path = public, private as $$
begin
  if doc is null or jsonb_typeof(doc) <> 'object' or octet_length(doc::text) > 100000
     or doc - array['why', 'words', 'reasons', 'decides', 'how', 'promised', 'repairs', 'lead', 'bundle'] <> '{}'::jsonb then
    raise exception 'the turnover is not valid' using errcode = '22023';
  end if;
end $$;

-- Security invoker on purpose: is_server() is true only for the functions below, never for a phone.
create or replace function private.guard_turnover() returns trigger
language plpgsql security invoker set search_path = public, private as $$
declare i interactions;
begin
  new.updated_at := now();
  if private.is_server() then return new; end if;
  select * into i from interactions where id = new.interaction_id;
  if i.id is null then raise exception 'the visit is not there yet' using errcode = '23503'; end if;
  perform private.check_turnover(new.doc);
  if new.kind = 'repair' then new.doc := new.doc - 'bundle'; end if; -- technicians, plumbers and electricians never see those prices
  if tg_op = 'UPDATE' then
    if new.interaction_id <> old.interaction_id then raise exception 'a turnover stays with its visit' using errcode = '22023'; end if;
    if old.status in ('started', 'done') then return old; end if;
    if new.rev <= old.rev then -- the same turnover, with more in it by now
      old.doc := new.doc;
      old.updated_at := now();
      return old;
    end if;
  end if;
  new.tenant_id := i.tenant_id;
  new.customer_ref := i.customer_ref;
  new.customer_id := coalesce(i.customer_id, (select id from customers where tenant_id = i.tenant_id and external_ref = i.customer_ref));
  new.from_member := i.member_id;
  new.from_team := i.team_id;
  new.status := case when new.status = 'withdrawn' then 'withdrawn' else 'waiting' end;
  -- someone who can't take it (their trades changed since, or it is the sender): a leader picks
  if new.to_member is not null and (new.to_member = i.member_id or not private.can_take(new.to_member, i.tenant_id, new.kind, new.trade)) then
    new.to_member := null;
  end if;
  if new.day is null or new.part is null then new.set_at := null; end if;
  new.result := null;
  new.next_visit := null;
  new.confirmed_at := null;
  new.confirmed_by := null;
  new.created_at := case when tg_op = 'UPDATE' then old.created_at else now() end;
  return new;
end $$;
drop trigger if exists guard on public.turnovers;
create trigger guard before insert or update on public.turnovers for each row execute function private.guard_turnover();

-- Managers and admins, and pod leaders when the sender or the next person is in their pod.
create or replace function private.manages_turnover(t public.turnovers) returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(t.tenant_id = private.my_tenant() and (
    private.my_role() in ('manager', 'admin')
    or (private.my_role() = 'lead' and private.my_team() is not null
        and (t.from_team = private.my_team() or (select team_id from members where id = t.to_member) = private.my_team()))), false)
$$;
create or replace function private.sees_turnover(t public.turnovers) returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(t.tenant_id = private.my_tenant() and (
    t.from_member = private.my_member()
    or (t.to_member = private.my_member() and t.status not in ('withdrawn', 'canceled'))
    or private.manages_turnover(t)), false)
$$;
grant execute on function private.sees_turnover(public.turnovers), private.manages_turnover(public.turnovers),
  private.can_take(uuid, uuid, text, text), private.check_turnover(jsonb) to authenticated;

alter table public.turnovers enable row level security;
drop policy if exists read on public.turnovers;
drop policy if exists own_insert on public.turnovers;
drop policy if exists own_update on public.turnovers;
create policy read on public.turnovers for select to authenticated using (private.sees_turnover(turnovers));
create policy own_insert on public.turnovers for insert to authenticated with check (private.owns_interaction(interaction_id));
create policy own_update on public.turnovers for update to authenticated
  using (private.owns_interaction(interaction_id)) with check (private.owns_interaction(interaction_id));

-- ---------- 3. lists, the handoff and the second visit ----------
create or replace function private.first_name(p uuid) returns text
language sql stable security definer set search_path = public as $$ select split_part(full_name, ' ', 1) from members where id = p $$;
revoke all on function private.first_name(uuid) from public, anon, authenticated;

create or replace function private.turnover_json(t public.turnovers) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object('id', t.id, 'rev', t.rev, 'visit', t.interaction_id, 'kind', t.kind, 'trade', t.trade, 'day', t.day, 'part', t.part,
    'status', t.status, 'at', t.created_at, 'from', private.first_name(t.from_member), 'to', private.first_name(t.to_member),
    'to_id', t.to_member, 'ref', t.customer_ref, 'name', c.name, 'city', c.city, 'state', c.state, 'job', i.external_job_id,
    'why', t.doc->>'why', 'words', t.doc->>'words', 'result', t.result)
  from interactions i left join customers c on c.id = t.customer_id where i.id = t.interaction_id
$$;
revoke all on function private.turnover_json(public.turnovers) from public, anon, authenticated;

-- Everyone a job can be turned over to, for the phone to list and keep for when there is no signal.
create or replace function public.turnover_people() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'role', role, 'trade', trade, 'sell_trades', sell_trades,
    'vouch', vouch) order by full_name), '[]'::jsonb)
  from members where tenant_id = private.my_tenant() and active and role in ('tech', 'sales') and id <> private.my_member()
$$;

-- Turned over to me, and what I turned over.
create or replace function public.my_turnovers() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'in', coalesce((select jsonb_agg(private.turnover_json(t) order by t.day nulls last, t.created_at) from turnovers t
      where t.tenant_id = private.my_tenant() and t.to_member = private.my_member() and t.status in ('waiting', 'calendar', 'started')), '[]'::jsonb),
    'out', coalesce((select jsonb_agg(private.turnover_json(t) order by t.created_at desc) from turnovers t
      where t.tenant_id = private.my_tenant() and t.from_member = private.my_member() and t.status <> 'withdrawn'
        and t.created_at > now() - interval '30 days'), '[]'::jsonb))
$$;

-- Everything the next person needs: the handoff and the scorecard of the visit it comes from.
create or replace function public.open_turnover(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select private.turnover_json(t) || jsonb_build_object('doc', t.doc, 'scorecard', (select s.doc from home_scorecards s where s.interaction_id = t.interaction_id))
  from turnovers t where t.id = p_id and private.sees_turnover(t)
$$;

-- The console's page: open ones, the last 30 days, and repairs over the limit that were done the same day.
create or replace function public.list_turnovers() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.is_leader() then raise exception 'leaders only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'list', coalesce((select jsonb_agg(private.turnover_json(t) order by t.created_at desc) from turnovers t
      where t.tenant_id = private.my_tenant() and private.manages_turnover(t) and t.status <> 'withdrawn'
        and (t.status in ('waiting', 'calendar', 'started') or t.updated_at > now() - interval '30 days')), '[]'::jsonb),
    'over', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'job', i.external_job_id, 'who', private.first_name(i.member_id),
        'at', i.started_at, 'total', i.field_data #> '{data,v_over,total}') order by i.started_at desc) from interactions i
      where i.tenant_id = private.my_tenant() and private.can_see(i.tenant_id, i.member_id, i.team_id)
        and i.started_at > now() - interval '30 days' and jsonb_typeof(i.field_data #> '{data,v_over}') = 'object'), '[]'::jsonb));
end $$;

-- p_do: 'calendar' (the time is confirmed), 'change' (who, day or part), 'cancel' or 'done'.
create or replace function public.set_turnover(p_id uuid, p_do text, p_to uuid default null, p_day date default null, p_part text default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare t turnovers;
begin
  select * into t from turnovers where id = p_id and tenant_id = private.my_tenant() for update;
  if t.id is null or not private.manages_turnover(t) then raise exception 'you cannot change this turnover' using errcode = '42501'; end if;
  if t.status not in ('waiting', 'calendar') and not (t.status = 'started' and p_do in ('done', 'cancel')) then
    raise exception 'this turnover is no longer open' using errcode = '22023';
  end if;
  if p_do = 'change' then
    if p_to is not null and (p_to = t.from_member or not private.can_take(p_to, t.tenant_id, t.kind, t.trade)) then
      raise exception 'this person is not approved for this job' using errcode = '22023';
    end if;
    if coalesce(p_part, 'morning') not in ('morning', 'afternoon', 'evening') then raise exception 'the time is not valid' using errcode = '22023'; end if;
    t.to_member := p_to; t.day := p_day; t.part := p_part; t.status := 'waiting'; t.confirmed_at := null; t.confirmed_by := null;
  elsif p_do = 'calendar' then
    if t.to_member is null or t.day is null or t.part is null then raise exception 'pick who is going, the day and the time first' using errcode = '22023'; end if;
    t.status := 'calendar'; t.confirmed_at := now(); t.confirmed_by := private.my_member();
  elsif p_do = 'cancel' then t.status := 'canceled';
  elsif p_do = 'done' then t.status := 'done';
  else raise exception 'not something a turnover does' using errcode = '22023';
  end if;
  update turnovers set to_member = t.to_member, day = t.day, part = t.part, status = t.status, confirmed_at = t.confirmed_at, confirmed_by = t.confirmed_by
    where id = t.id;
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (t.tenant_id, 'turnover.' || p_do, 'turnovers', t.id::text, jsonb_build_object('by', private.my_member(), 'to', t.to_member, 'day', t.day));
  return private.turnover_json(t);
end $$;

-- The second visit names the turnover it came from ({turnover: {id, result}} in its record): that marks it started, then done.
create or replace function private.follow_turnover() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare tid text := new.field_data #>> '{turnover,id}'; r jsonb := new.field_data #> '{turnover,result}';
begin
  if tid is null or tid !~ '^[0-9a-f-]{36}$' or new.status not in ('in_progress', 'completed') then return null; end if;
  if r is not null and (jsonb_typeof(r) <> 'object' or octet_length(r::text) > 4000) then r := null; end if;
  -- the sender may be a technician, who never sees the price of a replacement
  if exists (select 1 from turnovers t join members m on m.id = t.from_member where t.id = tid::uuid and m.role = 'tech') then r := r - 'total'; end if;
  update turnovers set next_visit = new.id, result = coalesce(r, result),
      status = case when status = 'done' or new.status = 'completed' then 'done' else 'started' end
    where id = tid::uuid and tenant_id = new.tenant_id and to_member = new.member_id and interaction_id <> new.id
      and status not in ('withdrawn', 'canceled') and (next_visit is null or next_visit = new.id);
  return null;
end $$;
drop trigger if exists follow_turnover on public.interactions;
create trigger follow_turnover after insert or update of status, field_data on public.interactions
  for each row when (new.field_data ? 'turnover') execute function private.follow_turnover();

revoke all on function public.turnover_people(), public.my_turnovers(), public.open_turnover(uuid), public.list_turnovers(),
  public.set_turnover(uuid, text, uuid, date, text) from public, anon;
grant execute on function public.turnover_people(), public.my_turnovers(), public.open_turnover(uuid), public.list_turnovers(),
  public.set_turnover(uuid, text, uuid, date, text) to authenticated;

-- ---------- 4. practice visits, reviews and complaints ----------
create table if not exists public.visits_left_out (
  interaction_id uuid primary key references public.interactions(id) on delete cascade,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  left_out_by    uuid references public.members(id) on delete set null,
  at             timestamptz not null default now()
);
comment on table public.visits_left_out is 'Visits a leader does not count in the measures, such as practice visits.';
alter table public.visits_left_out enable row level security;
drop policy if exists read on public.visits_left_out;
create policy read on public.visits_left_out for select to authenticated using (private.can_see_interaction(interaction_id));
revoke insert, update, delete on public.visits_left_out from anon, authenticated;

create or replace function public.leave_out_visit(p_id uuid, p_out boolean) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_leader() or not private.can_see_interaction(p_id) then raise exception 'leaders only' using errcode = '42501'; end if;
  if p_out then
    insert into visits_left_out (interaction_id, tenant_id, left_out_by) values (p_id, private.my_tenant(), private.my_member()) on conflict do nothing;
  else
    delete from visits_left_out where interaction_id = p_id;
  end if;
  return coalesce(p_out, false);
end $$;
revoke all on function public.leave_out_visit(uuid, boolean) from public, anon;
grant execute on function public.leave_out_visit(uuid, boolean) to authenticated;

create table if not exists public.visit_feedback (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  member_id  uuid references public.members(id) on delete set null,   -- who it is about
  team_id    uuid references public.teams(id) on delete set null,
  kind       text not null check (kind in ('review', 'complaint')),
  said_on    date not null,
  words      text not null check (char_length(words) between 1 and 1000),
  pressure   boolean not null,
  added_by   uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists visit_feedback_tenant on public.visit_feedback (tenant_id, said_on desc);
comment on table public.visit_feedback is 'Reviews and complaints a leader typed in. Never in the learning store.';
alter table public.visit_feedback enable row level security;
drop policy if exists read on public.visit_feedback;
create policy read on public.visit_feedback for select to authenticated using (
  tenant_id = private.my_tenant() and (private.sees_company() or (private.my_role() = 'lead' and team_id = private.my_team())));
revoke insert, update, delete on public.visit_feedback from anon, authenticated;

create or replace function public.add_feedback(p_kind text, p_on date, p_member uuid, p_words text, p_pressure boolean) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare m members; out uuid;
begin
  if not private.is_leader() then raise exception 'leaders only' using errcode = '42501'; end if;
  if p_member is not null then
    select * into m from members where id = p_member and tenant_id = private.my_tenant();
    if m.id is null then raise exception 'this person is not in your company' using errcode = '42501'; end if;
  end if;
  if private.my_role() = 'lead' and (private.my_team() is null or m.team_id is distinct from private.my_team()) then
    raise exception 'pick someone in your pod' using errcode = '42501';
  end if;
  if not coalesce(p_kind in ('review', 'complaint'), false) or p_on is null or p_on > current_date + 1 or p_pressure is null
     or char_length(btrim(coalesce(p_words, ''))) not between 1 and 1000 then
    raise exception 'type what they said, up to 1,000 characters, and a date that is not in the future' using errcode = '22023';
  end if;
  insert into visit_feedback (tenant_id, member_id, team_id, kind, said_on, words, pressure, added_by)
    values (private.my_tenant(), m.id, m.team_id, p_kind, p_on, btrim(p_words), p_pressure, private.my_member()) returning id into out;
  return out;
end $$;
create or replace function public.remove_feedback(p_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_leader() then raise exception 'leaders only' using errcode = '42501'; end if;
  delete from visit_feedback where id = p_id and tenant_id = private.my_tenant() and (private.my_role() <> 'lead' or team_id = private.my_team());
  if not found then raise exception 'not found' using errcode = '42501'; end if;
end $$;
revoke all on function public.add_feedback(text, date, uuid, text, boolean), public.remove_feedback(uuid) from public, anon;
grant execute on function public.add_feedback(text, date, uuid, text, boolean), public.remove_feedback(uuid) to authenticated;

-- ---------- 5. how visits are run ----------
-- Finished Whole-Home Visits only (they alone have a lead card), without the ones a leader left out. Counts, never words.
-- A visit that came from a turnover isn't asked for a second health check, so it isn't in the first two measures.
create or replace function public.visit_measures(p_weeks int default 8, p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare
  t uuid := p_team;
  since date := (now() - make_interval(weeks => least(greatest(coalesce(p_weeks, 8), 1), 104)))::date;
  roles jsonb;
begin
  if not (private.is_leader() or coalesce(private.my_role(), '') = 'analyst') then raise exception 'leaders only' using errcode = '42501'; end if;
  if private.my_role() = 'lead' then
    t := private.my_team();
    if t is null then raise exception 'no pod' using errcode = '42501'; end if;
  end if;
  if t is not null and not exists (select 1 from teams where id = t and tenant_id = private.my_tenant()) then raise exception 'no such pod' using errcode = '42501'; end if;

  with visits as (
    select i.id, i.track, i.ended_at, i.field_data->'data' as d, i.field_data ? 'turnover' as followed,
           case when i.track = 'sales' then 'sales' else coalesce(i.field_data #>> '{person,trade}', 'hvac') end as role
      from interactions i
     where i.tenant_id = private.my_tenant() and i.status = 'completed' and coalesce(i.ended_at, i.started_at) >= since
       and i.track in ('tech', 'sales') and i.field_data->'data' ? 'v_lead' and (t is null or i.team_id = t)
       and not exists (select 1 from visits_left_out o where o.interaction_id = i.id)
  ), facts as (
    select v.role, not v.followed as fresh, coalesce(v.d->>'v_health', '') as health, coalesce(v.d->>'v_checked', '') = 'done' as checked,
           o.any_sent or case when jsonb_typeof(v.d->'v_why_turn') = 'array' then jsonb_array_length(v.d->'v_why_turn') > 0 else false end as reason,
           o.in_time,
           exists (select 1 from home_scorecards s where s.interaction_id = v.id and jsonb_array_length(s.doc->'plan') > 0) as plan,
           coalesce(v.d->>'f_next_date', '') ~ '^\d{4}-\d{2}-\d{2}$' as dated
      from visits v cross join lateral (
        select count(*) > 0 as any_sent, coalesce(bool_or(x.set_at is not null and x.set_at <= coalesce(v.ended_at, now())), false) as in_time
          from turnovers x where x.interaction_id = v.id and x.status <> 'withdrawn') o
  ), counted as (
    select role,
      count(*) filter (where fresh) as visits,
      count(*) filter (where fresh and health like 'Yes%' and checked) as checked,
      count(*) filter (where fresh and health <> '') as asked,
      count(*) filter (where fresh and health like 'Yes%') as accepted,
      count(*) filter (where reason) as turn,
      count(*) filter (where reason and in_time) as timed,
      count(*) filter (where plan) as plans,
      count(*) filter (where plan and (dated or in_time)) as dated
      from facts group by role
  )
  select coalesce(jsonb_object_agg(role, to_jsonb(counted) - 'role'), '{}'::jsonb) into roles from counted;
  return jsonb_build_object('since', since, 'roles', roles, 'feedback', (select jsonb_build_object('all', count(*), 'pressure', count(*) filter (where pressure))
    from visit_feedback f where f.tenant_id = private.my_tenant() and f.said_on >= since and (t is null or f.team_id = t)));
end $$;
revoke all on function public.visit_measures(int, uuid) from public, anon;
grant execute on function public.visit_measures(int, uuid) to authenticated;
