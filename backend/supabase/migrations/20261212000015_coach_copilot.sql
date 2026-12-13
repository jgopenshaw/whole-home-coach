-- Whole-Home Coach: coach drafts with leader approval (upgrade 19, functions/copilot).
--
-- A tech asks a question during a visit. On the live monitor the AI drafts an answer from the company's
-- process and the leader's own past replies. Nothing reaches the tech until the leader taps Send, with
-- or without edits. Every outcome is kept here, so the next drafts follow how this leader actually answers:
--   sent      sent as drafted
--   edited    the leader changed it, then sent (draft and final text both kept)
--   replaced  the leader ignored it and typed their own reply
--   dismissed the leader closed it without sending
-- Drafts imitate the leader's writing (wording, length, tone), never a voice.
-- Safety questions (gas, CO, smoke, sparks...) are never drafted: the leader answers those directly.
-- Discounts, prices outside the price book and promises come flagged "Check before sending" (check_first).
--
-- Data: copilot_drafts stays inside the company (row level security, like the rest of the visit). It is
-- not exported to the shared AI learning store. It is what Phase 2 will be measured on: per topic, how
-- often the leader sends the draft unchanged.

create table if not exists public.copilot_drafts (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  team_id        uuid references public.teams(id) on delete set null,
  leader_id      uuid not null references public.members(id),   -- the leader the draft was written for
  interaction_id uuid references public.interactions(id) on delete set null,
  employee_name  text,                                           -- first name shown on the monitor
  question       text not null,
  step           text,
  topic          text,                                           -- price / discount / technical / process / scheduling / other
  draft          text,
  confidence     real,
  check_first    boolean not null default false,                 -- the AI says the leader must decide this (price outside the book, discount...)
  reason         text,
  model          text,
  model_run_id   uuid references public.model_runs(id) on delete set null,
  status         text not null default 'drafted' check (status in ('drafted','sent','edited','replaced','dismissed','failed')),
  final_text     text,
  edit_ratio     real check (edit_ratio between 0 and 1),        -- 0 = sent unchanged, 1 = all rewritten
  created_at     timestamptz not null default now(),
  decided_at     timestamptz
);
create index if not exists copilot_drafts_leader on public.copilot_drafts (leader_id, created_at desc);
create index if not exists copilot_drafts_team on public.copilot_drafts (tenant_id, team_id, created_at desc);

alter table public.copilot_drafts enable row level security;
-- leaders read their own drafts; managers and admins read the company's. Writes go through the functions below.
drop policy if exists read on public.copilot_drafts;
create policy read on public.copilot_drafts for select to authenticated
  using (tenant_id = private.my_tenant() and (leader_id = private.my_member() or private.my_role() in ('manager','admin')));
grant select on public.copilot_drafts to authenticated;
grant all on public.copilot_drafts to service_role;

-- What the next draft learns from: this leader's recent answers (copilot outcomes first, then the
-- replies they typed during visits before the copilot existed), and the edits they made to drafts.
create or replace function private.copilot_examples(p_leader uuid, p_n integer default 12)
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select id, tenant_id, team_id, role from members where id = p_leader),
  decided as (
    select d.question as q, d.step, d.final_text as a, d.status, d.draft, coalesce(d.decided_at, d.created_at) as at
      from copilot_drafts d, me
     where d.leader_id = me.id and d.status in ('sent','edited','replaced') and coalesce(d.final_text, '') <> ''
     order by coalesce(d.decided_at, d.created_at) desc limit p_n
  ),
  -- before the copilot: a question from the tech followed by a leader message in the same visit
  typed as (
    select q.text as q, null::text as step, a.text as a, a.at
      from me
      join interactions i on i.tenant_id = me.tenant_id and (me.role in ('manager','admin') or i.team_id is not distinct from me.team_id)
      join coach_events q on q.interaction_id = i.id and q.kind = 'question'
      join lateral (select c.text, c.at from coach_events c
                     where c.interaction_id = i.id and c.kind = 'leader_message' and c.at > q.at and c.at < q.at + interval '15 minutes'
                       and coalesce(c.text, '') <> '' and c.payload->>'copilot' is null
                     order by c.at limit 1) a on true
     where coalesce(q.text, '') <> ''
     order by q.at desc limit p_n
  )
  select jsonb_build_object(
    'replies', coalesce((select jsonb_agg(x) from (
        select q, step, a from (select q, step, a, at from decided union all select q, step, a, at from typed) u
         order by at desc limit p_n) x), '[]'::jsonb),
    'edits', coalesce((select jsonb_agg(jsonb_build_object('q', q, 'draft', draft, 'final', a)) from (
        select * from decided where status = 'edited' and draft is not null order by at desc limit 5) e), '[]'::jsonb)
  )
$$;
revoke all on function private.copilot_examples(uuid, integer) from public;

-- For the copilot function (service key): who the leader is, their writing examples, and the active process.
create or replace function public.copilot_context(p_user uuid, p_interaction uuid default null, p_track text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me members; i interactions; tr text; def jsonb; ten tenants;
begin
  select * into me from members where user_id = p_user and active limit 1;
  if me.id is null or me.role not in ('lead','manager','admin') then return null; end if;
  if p_interaction is not null then
    select * into i from interactions where id = p_interaction and tenant_id = me.tenant_id;
    -- a pod lead drafts only for their own pod's visits
    if i.id is not null and me.role = 'lead' and i.team_id is distinct from me.team_id then return null; end if;
  end if;
  select * into ten from tenants where id = me.tenant_id;
  tr := coalesce(i.track, nullif(p_track, ''), 'tech');
  select v.definition into def from process_versions v
   where v.tenant_id = me.tenant_id and v.track = tr and v.is_active
     and (v.team_id is null or v.team_id is not distinct from coalesce(i.team_id, me.team_id))
   order by (v.team_id is null), v.published_at desc limit 1;
  return jsonb_build_object(
    'leader', jsonb_build_object('id', me.id, 'name', me.full_name, 'role', me.role, 'team_id', me.team_id, 'tenant_id', me.tenant_id),
    'company', ten.name,
    'interaction', case when i.id is null then null else jsonb_build_object('id', i.id, 'track', i.track, 'team_id', i.team_id) end,
    'track', tr,
    'process', def,
    'examples', private.copilot_examples(me.id)
  );
end $$;
revoke all on function public.copilot_context(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.copilot_context(uuid, uuid, text) to service_role;

-- The leader's decision on a draft. Only the leader it was written for can record it, once.
create or replace function public.copilot_record(p_id uuid, p_status text, p_final text default null, p_edit_ratio real default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d copilot_drafts; st text := p_status; r real;
begin
  if p_status not in ('sent','edited','replaced','dismissed') then raise exception 'unknown status %', p_status; end if;
  select * into d from copilot_drafts where id = p_id for update;
  if d.id is null or d.leader_id is distinct from private.my_member() then raise exception 'not allowed'; end if;
  if d.status <> 'drafted' then return jsonb_build_object('ok', true, 'status', d.status, 'already', true); end if;
  r := case when p_status = 'dismissed' then null else greatest(0, least(1, coalesce(p_edit_ratio, 0))) end;
  -- "sent" with changes is an edit; "edited" without any change is a plain send
  if st = 'sent' and coalesce(p_final, d.draft) is distinct from d.draft then st := 'edited'; end if;
  if st = 'edited' and coalesce(p_final, d.draft) is not distinct from d.draft then st := 'sent'; r := 0; end if;
  update copilot_drafts set status = st, final_text = case when st = 'dismissed' then null else coalesce(p_final, d.draft) end,
         edit_ratio = case when st = 'sent' then 0 else r end, decided_at = clock_timestamp()
   where id = p_id;
  perform private.emit(d.tenant_id, 'copilot.' || st, 'copilot_drafts', d.id::text, d.interaction_id, jsonb_build_object('draft_id', d.id, 'topic', d.topic));
  return jsonb_build_object('ok', true, 'status', st);
end $$;
revoke all on function public.copilot_record(uuid, text, text, real) from public, anon;
grant execute on function public.copilot_record(uuid, text, text, real) to authenticated;

-- How the copilot is doing for me (a manager or admin: the whole company), by topic. Phase 2 gate input.
create or replace function public.copilot_stats(p_days integer default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (
    select * from copilot_drafts
     where tenant_id = private.my_tenant() and created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
       and (leader_id = private.my_member() or private.my_role() in ('manager','admin'))
       and private.is_leader()
  )
  select jsonb_build_object(
    'days', p_days,
    'drafts', (select count(*) from d where status <> 'failed'),
    'sent', (select count(*) from d where status = 'sent'),
    'edited', (select count(*) from d where status = 'edited'),
    'replaced', (select count(*) from d where status = 'replaced'),
    'dismissed', (select count(*) from d where status = 'dismissed'),
    'open', (select count(*) from d where status = 'drafted'),
    'avg_edit', (select round(avg(edit_ratio)::numeric, 2) from d where status in ('sent','edited')),
    'by_topic', coalesce((select jsonb_agg(t order by t.n desc) from (
        select coalesce(topic, 'other') as topic, count(*) as n,
               count(*) filter (where status = 'sent') as sent,
               count(*) filter (where status in ('sent','edited','replaced','dismissed')) as decided
          from d where status <> 'failed' group by 1) t), '[]'::jsonb)
  )
$$;
revoke all on function public.copilot_stats(integer) from public, anon;
grant execute on function public.copilot_stats(integer) to authenticated;
