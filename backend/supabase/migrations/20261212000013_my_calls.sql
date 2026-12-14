-- Whole-Home Coach: the tech's own call page (field app > My calls) and 7-day commitments (upgrade 17).
-- A tech sees exactly what their pod leader sees about their visits: score, the one thing done well,
-- the one thing to work on, the leader's notes, whether it was reviewed and whether the follow-up went out,
-- and the habit they agreed to work on this week.

create table if not exists public.commitments (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  member_id      uuid not null references public.members(id) on delete cascade,   -- who commits
  set_by         uuid references public.members(id),                              -- the leader in the 1-on-1
  interaction_id uuid references public.interactions(id) on delete set null,      -- the visit it came from, if any
  text           text not null check (length(text) between 1 and 500),
  focus          text check (focus is null or length(focus) <= 120),              -- scorecard area, e.g. "Discovery"
  support        jsonb not null default '[]'::jsonb,                              -- what the leader will do to help
  starts_at      timestamptz not null default now(),
  ends_at        timestamptz not null default now() + interval '7 days',
  created_at     timestamptz not null default now()
);
create index if not exists commitments_member on public.commitments (member_id, created_at desc);
alter table public.commitments enable row level security;

-- Who may coach whom: a pod leader their own pod, managers and admins anyone in their own company. Never across companies.
create or replace function private.can_coach(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members m where m.id = p_member and m.tenant_id = private.my_tenant()
                   and ((private.my_role() in ('manager', 'admin'))
                        or (private.my_role() = 'lead' and m.team_id is not distinct from private.my_team())))
$$;

-- The company comes from the person committing, the author from whoever is signed in (never from the browser).
create or replace function private.fill_commitment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select tenant_id into new.tenant_id from members where id = new.member_id;
  new.set_by := coalesce(private.my_member(), new.set_by);
  if new.interaction_id is not null and not exists (select 1 from interactions i where i.id = new.interaction_id and i.member_id = new.member_id) then
    new.interaction_id := null;   -- only a visit of the same person
  end if;
  return new;
end $$;
drop trigger if exists fill_commitment on public.commitments;
create trigger fill_commitment before insert on public.commitments for each row execute function private.fill_commitment();

drop policy if exists read on public.commitments;
drop policy if exists leader_insert on public.commitments;
drop policy if exists leader_update on public.commitments;
create policy read on public.commitments for select to authenticated
  using (member_id = private.my_member() or private.can_coach(member_id));
create policy leader_insert on public.commitments for insert to authenticated
  with check (private.is_leader() and private.can_coach(member_id));
create policy leader_update on public.commitments for update to authenticated
  using (private.is_leader() and private.can_coach(member_id));
-- no delete policy: a commitment is replaced by a newer one, not removed

-- Everything for the signed-in employee's My calls page, in one call. Only their own visits.
-- Score: best_score() (the leader's, then the full recording's, then AI, then the phone's).
create or replace function public.my_calls(p_days integer default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select private.my_member() id),
  v as (
    select i.id, i.track, i.started_at, i.ended_at, i.outcome, i.external_job_id job, i.status,
           sc.total, coalesce(nullif(sc.max, 0), 100) max, sc.tier, sc.scorecard, sc.scored_by, sx.strengths, sx.improvements, sx.items,
           (select s.items from scores s where s.interaction_id = i.id and s.scorecard = 'compliance'
             order by case s.scored_by when 'transcript' then 0 else 1 end, s.created_at desc limit 1) compliance,
           (select x.payload->>'headline' from insights x where x.interaction_id = i.id and x.kind = 'summary' and x.source = 'ai' order by x.id desc limit 1) headline,
           (select x.payload->>'status' from insights x where x.interaction_id = i.id and x.kind = 'communication' and x.source = 'ai' order by x.id desc limit 1) followup,
           (select jsonb_agg(jsonb_build_object('text', n.text, 'by', a.full_name, 'at', n.created_at) order by n.created_at)
              from notes n left join members a on a.id = n.member_id where n.interaction_id = i.id and n.member_id is distinct from i.member_id) leader_notes,
           exists (select 1 from scores s2 where s2.interaction_id = i.id and s2.scored_by = 'leader')
             or exists (select 1 from notes n2 where n2.interaction_id = i.id and n2.member_id is distinct from i.member_id) reviewed
      from interactions i
      left join lateral (select b.total, b.max, b.tier, b.scorecard, b.scored_by from public.best_score(i.id) b limit 1) sc on true
      -- done well / to work on: from the best score that has them (a leader's overall score may have none)
      left join lateral (select s.strengths, s.improvements, s.items from scores s
                          where s.interaction_id = i.id and s.scorecard in ('leader', 'tech_visit', 'sales_100', 'process_adherence', 'compliance')
                            and (coalesce(cardinality(s.strengths), 0) > 0 or coalesce(cardinality(s.improvements), 0) > 0 or s.items is not null)
                          order by case s.scored_by when 'leader' then 0 when 'transcript' then 1 when 'ai' then 2 else 3 end,
                                   case s.scorecard when 'leader' then 0 when 'tech_visit' then 1 when 'sales_100' then 1 when 'process_adherence' then 2 else 3 end
                          limit 1) sx on true
     where i.member_id = (select id from me) and i.status <> 'abandoned'
       and i.started_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 120)))
     order by i.started_at desc limit 50)
  select case when (select id from me) is null then null else jsonb_build_object(
    'visits', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'track', track, 'started_at', started_at, 'outcome', outcome, 'job', job, 'status', status,
        'score', case when total is null then null else round((total / max * 100)::numeric)::int end, 'tier', tier, 'scorecard', scorecard, 'scored_by', scored_by,
        'strengths', to_jsonb(strengths), 'improvements', to_jsonb(improvements), 'items', items, 'compliance', compliance,
        'headline', headline, 'followup', followup, 'leader_notes', leader_notes, 'reviewed', reviewed) order by started_at desc) from v), '[]'::jsonb),
    'commitment', (select jsonb_build_object('text', c.text, 'focus', c.focus, 'support', c.support, 'by', a.full_name, 'starts_at', c.starts_at, 'ends_at', c.ends_at)
                     from commitments c left join members a on a.id = c.set_by
                    where c.member_id = (select id from me) order by c.created_at desc limit 1),
    'week', (select jsonb_build_object('visits', count(*), 'avg_score', round(avg(total / max * 100))::int,
                      'required', sum(coalesce((compliance->>'req')::int, 0)), 'done', sum(coalesce((compliance->>'done')::int, 0)))
               from v where started_at >= now() - interval '7 days')
  ) end
$$;
revoke all on function public.my_calls(integer) from public, anon;
grant execute on function public.my_calls(integer) to authenticated;
