-- Whole-Home Coach: the discovery score (upgrade 32).
-- The rescore function now saves a 'discovery' scorecard for every visit where the employee asked questions: the
-- whole conversation replayed through the Question Engine (open questions, must-asks, depth on the ladder, doors
-- followed, recap and #1 priority, habits). Its items hold numbers, labels, the employee's best question, and missed
-- doors as moments and topics: no customer words.
-- Here: the scoreboard gets the average discovery score per week and for the pilot, and the phone's My calls page
-- gets my_discovery(): the employee's own discovery scores, habit counts and the trend.

-- visit_facts gains a column, so it is dropped and made again; scoreboard() is made again to report it.
drop function if exists private.visit_facts(uuid, uuid, timestamptz, timestamptz);
create or replace function private.visit_facts(p_tenant uuid, p_team uuid, p_from timestamptz, p_to timestamptz)
returns table (id uuid, team_id uuid, started_at timestamptz, opportunity boolean, sold boolean, amount numeric,
               req integer, done integer, coached boolean, discovery numeric)
language sql stable security definer set search_path = public as $$
  select i.id, i.team_id, i.started_at,
         i.track = 'sales'
           or coalesce(private.num(coalesce(i.field_data->'data'->'f_age'->>'v', i.field_data->'data'->>'f_age')), 0) >= 10
           or exists (select 1 from jsonb_each(case when jsonb_typeof(i.field_data->'data'->'__hh'->'d') = 'object' then i.field_data->'data'->'__hh'->'d' else '{}'::jsonb end) e(k, v)
                       where jsonb_typeof(e.v) = 'object' and (
                             (split_part(e.k, '@', 1) in ('hvac', 'wh') and coalesce(private.num(e.v->>'age'), 0) >= 10)
                          or (split_part(e.k, '@', 1) = 'elec' and coalesce(private.num(e.v->>'age'), 0) >= 25)))
           or exists (select 1 from options o where o.interaction_id = i.id and o.title ~* '(replace|new system|replacement|install)'),
         coalesce(i.sold_amount, 0) > 0 or coalesce(i.outcome, '') ~* '^\s*sold',
         nullif(i.sold_amount, 0),
         coalesce((cp.items->>'req')::int, 0), coalesce((cp.items->>'done')::int, 0),
         exists (select 1 from coach_events c where c.interaction_id = i.id and c.actor = 'leader')
           or exists (select 1 from step_events e where e.interaction_id = i.id and e.event = 'guided_back')
           or exists (select 1 from scores s where s.interaction_id = i.id and s.scored_by = 'leader')
           or exists (select 1 from notes n where n.interaction_id = i.id and n.member_id is distinct from i.member_id),
         (select s.total from scores s where s.interaction_id = i.id and s.scorecard = 'discovery' order by s.created_at desc limit 1)
    from interactions i
    left join lateral (select s.items from scores s where s.interaction_id = i.id and s.scorecard = 'compliance'
                        order by case s.scored_by when 'transcript' then 0 else 1 end, s.created_at desc limit 1) cp on true
   where i.tenant_id = p_tenant and (p_team is null or i.team_id = p_team)
     and i.status = 'completed' and i.track in ('tech', 'sales')
     and i.started_at >= p_from and i.started_at < p_to
$$;
revoke all on function private.visit_facts(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function private.scoreboard(p_tenant uuid, p_team uuid, p_weeks integer) returns jsonb
language sql stable security definer set search_path = public as $$
  with tz as (select private.tenant_tz(p_tenant) tz),
  bounds as (   -- weeks start on Monday (date_trunc('week') is Monday-based)
    select gs.n, ((date_trunc('week', now() at time zone tz.tz) - make_interval(weeks => gs.n)) at time zone tz.tz) wk_from,
           ((date_trunc('week', now() at time zone tz.tz) - make_interval(weeks => gs.n - 1)) at time zone tz.tz) wk_to
      from tz, generate_series(0, greatest(1, least(coalesce(p_weeks, 8), 26)) - 1) gs(n)),
  f as (select * from private.visit_facts(p_tenant, p_team, (select min(wk_from) from bounds), now() + interval '1 minute')),
  wk as (
    select b.n, b.wk_from, b.wk_to,
           count(f.id) visits,
           count(f.id) filter (where f.opportunity) opp,
           count(f.id) filter (where f.opportunity and f.sold) opp_sold,
           avg(f.amount) filter (where f.sold and f.amount is not null) avg_ticket,
           count(f.id) filter (where f.sold and f.amount is not null) tickets,
           sum(f.req) req, sum(f.done) done,
           count(f.id) filter (where f.coached) coached,
           avg(f.discovery) discovery, count(f.discovery) discovery_n
      from bounds b left join f on f.started_at >= b.wk_from and f.started_at < b.wk_to
     group by b.n, b.wk_from, b.wk_to),
  pilot as (select (settings->'pilot') p from tenants where id = p_tenant)
  select jsonb_build_object(
    'timezone', (select tz from tz),
    'pilot_start', (select p->>'start' from pilot),
    'baseline', coalesce((select p->'baseline' from pilot), '{}'::jsonb),
    'weeks', coalesce((select jsonb_agg(jsonb_build_object(
        'week_of', (wk_from at time zone (select tz from tz))::date, 'current', n = 0,
        'visits', visits, 'opportunity_calls', opp, 'sold', opp_sold,
        'close_rate', case when opp > 0 then round(opp_sold::numeric * 100 / opp, 1) end,
        'avg_ticket', round(avg_ticket), 'tickets', tickets,
        'checklist_pct', case when req > 0 then round(done::numeric * 100 / req, 1) end,
        'calls_coached', coached,
        'discovery_avg', round(discovery), 'discovery_calls', discovery_n) order by wk_from) from wk), '[]'::jsonb),
    'pilot_total', (select jsonb_build_object('visits', count(*), 'opportunity_calls', count(*) filter (where opportunity),
        'close_rate', case when count(*) filter (where opportunity) > 0 then round((count(*) filter (where opportunity and sold))::numeric * 100 / count(*) filter (where opportunity), 1) end,
        'avg_ticket', round(avg(amount) filter (where sold and amount is not null)),
        'checklist_pct', case when sum(req) > 0 then round(sum(done)::numeric * 100 / sum(req), 1) end,
        'calls_coached', count(*) filter (where coached),
        'discovery_avg', round(avg(discovery)), 'discovery_calls', count(discovery))
      from private.visit_facts(p_tenant, p_team, coalesce((select (p->>'start')::date::timestamp at time zone (select tz from tz) from pilot), now() - make_interval(weeks => greatest(1, least(coalesce(p_weeks, 8), 26)))), now() + interval '1 minute'))
  )
$$;
revoke all on function private.scoreboard(uuid, uuid, integer) from public, anon, authenticated;


-- The signed-in employee's own discovery: per visit, the habit totals, the must-asks most often missed, and the
-- average against the period before. Only their own visits; numbers and labels only.
create or replace function public.my_discovery(p_days integer default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select private.my_member() id),
  span as (select greatest(1, least(coalesce(p_days, 30), 120)) d),
  d as (
    select distinct on (i.id) i.id, i.started_at, i.track, s.total, s.tier, s.items
      from interactions i join scores s on s.interaction_id = i.id and s.scorecard = 'discovery'
     where i.member_id = (select id from me) and i.status <> 'abandoned'
       and i.started_at >= now() - make_interval(days => (select d from span) * 2)
     order by i.id, s.created_at desc),
  cur as (select * from d where started_at >= now() - make_interval(days => (select d from span))),
  prev as (select * from d where started_at < now() - make_interval(days => (select d from span)))
  select case when (select id from me) is null then null else jsonb_build_object(
    'days', (select d from span),
    'calls', (select count(*) from cur),
    'avg', (select round(avg(total))::int from cur),
    'avg_before', (select round(avg(total))::int from prev),
    'questions', (select coalesce(sum((items->>'questions')::int), 0) from cur),
    'open', (select coalesce(sum((items->>'open')::int), 0) from cur),
    'habits', coalesce((select jsonb_object_agg(k, n) from (select h.key k, sum(h.value::int) n from cur, jsonb_each_text(coalesce(cur.items->'habits', '{}'::jsonb)) h group by h.key) x), '{}'::jsonb),
    'missed_must', coalesce((select jsonb_object_agg(k, n) from (select m->>'k' k, count(*) n from cur, jsonb_array_elements(coalesce(cur.items->'must', '[]'::jsonb)) m
                                                               where not coalesce((m->>'asked')::boolean, false) group by m->>'k') x), '{}'::jsonb),
    'visits', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'started_at', started_at, 'track', track, 'total', total, 'tier', tier,
                         'parts', items->'parts', 'best', items->'best', 'missed', items->'missed') order by started_at desc) from cur), '[]'::jsonb)
  ) end
$$;
revoke all on function public.my_discovery(integer) from public, anon;
grant execute on function public.my_discovery(integer) to authenticated;
