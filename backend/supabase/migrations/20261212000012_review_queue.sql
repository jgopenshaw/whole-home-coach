-- Whole-Home Coach: leader review queue and the 6 AM review email (upgrade 16, functions/digest)
-- Each morning each pod leader gets the visits worth their time from the day before:
--   up to 3 to review: a safety flag first, then the lowest score, then the most required items missed
--   (spare places go to other calls under 85 or with misses; each call is picked once),
--   1 call to praise, and the pod's checklist completion (required items done / required, every track).
-- The console shows the same queue at the top of Visits. Days follow the company's time zone
-- (tenants.settings.timezone, default America/Phoenix). No customer names anywhere in it.

create or replace function private.tenant_tz(p_tenant uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(settings->>'timezone', ''), 'America/Phoenix') from tenants where id = p_tenant
$$;

-- One row per finished visit of a pod in a window, with what the queue needs.
-- Score: best_score() (the leader's, then the full recording's, then AI, then the phone's).
create or replace function private.review_rows(p_team uuid, p_from timestamptz, p_to timestamptz)
returns table (id uuid, member_id uuid, employee text, track text, started_at timestamptz, outcome text, job text,
               score real, score_max real, tier text, scored_by text, req integer, done integer, missed_steps integer,
               safety text[], headline text, reviewed boolean)
language sql stable security definer set search_path = public as $$
  select i.id, i.member_id, m.full_name, i.track, i.started_at, i.outcome, i.external_job_id,
         sc.total, coalesce(nullif(sc.max, 0), 100), sc.tier, sc.scored_by,
         coalesce((cp.items->>'req')::int, 0), coalesce((cp.items->>'done')::int, 0),
         (select count(distinct e.step_id)::int from step_events e where e.interaction_id = i.id and e.event = 'missed'),
         array(select distinct f from (
             select jsonb_array_elements_text(x.payload->'safety_flags') f from insights x where x.interaction_id = i.id and x.kind = 'summary' and x.source = 'ai'
             union all
             select coalesce(c.text, 'Safety question sent to the leader') from coach_events c where c.interaction_id = i.id and coalesce((c.payload->>'safety')::boolean, false)
             union all
             select r.label || ': failed' from checklist_results r where r.interaction_id = i.id and r.passed = false
                and r.label ~* '(carbon monoxide|\mCO\M|gas leak|gas smell|heat exchanger|rollout|flame roll|scorch|melted|exposed wir|scald|double.tap|water near)'
           ) s where f is not null and f <> '' limit 4),
         (select x.payload->>'headline' from insights x where x.interaction_id = i.id and x.kind = 'summary' and x.source = 'ai' order by x.id desc limit 1),
         exists (select 1 from notes n where n.interaction_id = i.id and n.member_id is distinct from i.member_id)
           or exists (select 1 from scores s2 where s2.interaction_id = i.id and s2.scored_by = 'leader')
    from interactions i
    join members m on m.id = i.member_id
    left join lateral (select b.total, b.max, b.tier, b.scored_by from public.best_score(i.id) b limit 1) sc on true
    left join lateral (
      select s.items from scores s where s.interaction_id = i.id and s.scorecard = 'compliance'
       order by case s.scored_by when 'transcript' then 0 else 1 end, s.created_at desc limit 1) cp on true
   where i.team_id = p_team and i.status = 'completed'
     and coalesce(i.ended_at, i.started_at) >= p_from and coalesce(i.ended_at, i.started_at) < p_to
$$;

-- The queue for one pod and window, as one JSON document (digest email and console).
create or replace function private.review_queue(p_team uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (
    select r.*, case when r.score is null then null else round((r.score / r.score_max * 100)::numeric)::int end pct,
           greatest(r.req - r.done, 0) missed_req
      from private.review_rows(p_team, p_from, p_to) r
  ),
  -- one place per reason, in order; a visit is picked once
  s1 as (select id, 1 slot, 'Safety: ' || array_to_string(safety, '; ') why from v where cardinality(safety) > 0 order by started_at limit 1),
  s2 as (select id, 2 slot, 'Lowest score: ' || pct || '/100' why from v where pct is not null and id not in (select id from s1) order by pct, started_at limit 1),
  s3 as (select id, 3 slot, missed_req || ' required item' || case when missed_req = 1 then '' else 's' end || ' missed' why from v
          where missed_req > 0 and id not in (select id from s1 union all select id from s2) order by missed_req desc, pct nulls last limit 1),
  s4 as (select id, 4 + row_number() over (order by pct nulls last, missed_req desc, started_at) slot,
                case when pct < 85 then 'Score under 85: ' || pct || '/100'
                     when missed_req > 0 then missed_req || ' required item' || case when missed_req = 1 then '' else 's' end || ' missed'
                     else missed_steps || ' step' || case when missed_steps = 1 then '' else 's' end || ' missed' end why
           from v where id not in (select id from s1 union all select id from s2 union all select id from s3)
            and (pct < 85 or missed_req > 0 or missed_steps > 0)),
  pick as (select * from (select * from s1 union all select * from s2 union all select * from s3 union all select * from s4) x order by slot limit 3),
  best as (select v.id from v where v.pct is not null and v.id not in (select id from pick) and cardinality(v.safety) = 0
            order by v.pct desc, v.missed_req, v.started_at limit 1),
  card as (select v.id, jsonb_build_object('id', v.id, 'member_id', v.member_id, 'employee', v.employee, 'track', v.track, 'started_at', v.started_at,
                    'job', v.job, 'outcome', v.outcome, 'score', v.pct, 'tier', v.tier, 'scored_by', v.scored_by, 'required', v.req, 'done', v.done,
                    'missed_required', v.missed_req, 'missed_steps', v.missed_steps, 'safety', to_jsonb(v.safety), 'headline', v.headline, 'reviewed', v.reviewed) j from v)
  select jsonb_build_object(
    'team_id', p_team, 'team', (select name from teams where id = p_team), 'from', p_from, 'to', p_to,
    'visits', (select count(*) from v),
    'checklist', jsonb_build_object('required', coalesce((select sum(req) from v), 0), 'done', coalesce((select sum(done) from v), 0),
                   'pct', (select case when sum(req) > 0 then round(sum(done)::numeric * 100 / sum(req))::int end from v)),
    'by_member', coalesce((select jsonb_agg(jsonb_build_object('member_id', member_id, 'employee', employee, 'visits', n, 'required', rq, 'done', dn,
                    'pct', case when rq > 0 then round(dn::numeric * 100 / rq)::int end, 'avg_score', avg_score) order by employee)
                  from (select member_id, employee, count(*) n, sum(req) rq, sum(done) dn, round(avg(pct))::int avg_score from v group by member_id, employee) g), '[]'::jsonb),
    'review', coalesce((select jsonb_agg(c.j || jsonb_build_object('why', p.why) order by p.slot) from pick p join card c on c.id = p.id), '[]'::jsonb),
    'praise', (select c.j || jsonb_build_object('why', 'Best call: ' || (c.j->>'score') || '/100') from best b join card c on c.id = b.id)
  )
$$;
revoke all on function private.review_queue(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.review_rows(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Console: the signed-in leader's queue. Pod leaders: their own pod only. Managers and admins: any pod of
-- their own company (their own pod by default). p_days = how many days back, ending now (1 to 31).
create or replace function public.review_queue(p_days integer default 1, p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t uuid := coalesce(p_team, private.my_team());
begin
  if not private.is_leader() then raise exception 'pod leaders, managers and admins only' using errcode = '42501'; end if;
  if t is null or not exists (select 1 from teams where id = t and tenant_id = private.my_tenant()) then raise exception 'no such pod' using errcode = '42501'; end if;
  if private.my_role() = 'lead' and t is distinct from private.my_team() then raise exception 'not your pod' using errcode = '42501'; end if;
  return private.review_queue(t, now() - make_interval(days => greatest(1, least(coalesce(p_days, 1), 31))), now());
end $$;
revoke all on function public.review_queue(integer, uuid) from public, anon;
grant execute on function public.review_queue(integer, uuid) to authenticated;

-- Digest (server only): one day (default yesterday) in each company's time zone, every pod with an active leader.
-- -> [{tenant, team, day, tz, leaders: [{name, email}], queue}]
create or replace function public.digest_data(p_day date default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('tenant', te.name, 'tenant_id', te.id, 'team', tm.name, 'day', d.day, 'tz', d.tz,
           'leaders', (select jsonb_agg(jsonb_build_object('name', m.full_name, 'email', m.email)) from members m
                        where m.team_id = tm.id and m.role = 'lead' and m.active),
           'queue', private.review_queue(tm.id, (d.day::timestamp at time zone d.tz), ((d.day + 1)::timestamp at time zone d.tz)))
         order by te.name, tm.name), '[]'::jsonb)
    from tenants te
    join teams tm on tm.tenant_id = te.id
    cross join lateral (select private.tenant_tz(te.id) tz) z
    cross join lateral (select coalesce(p_day, ((now() at time zone z.tz)::date - 1)) as day, z.tz) d
   where exists (select 1 from members m where m.team_id = tm.id and m.role = 'lead' and m.active)
$$;
revoke all on function public.digest_data(date) from public, anon, authenticated;
grant execute on function public.digest_data(date) to service_role;
