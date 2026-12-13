-- Whole-Home Coach: pilot scoreboard, baseline vs. pilot week by week (upgrade 18).
--
-- Measures (each week, Monday to Sunday in the company's time zone), technician and sales visits:
--   close rate on opportunity calls  sold / opportunity calls. An opportunity call is a sales consultation, or a
--                                    technician visit where a replacement is a real option for the homeowner:
--                                    the heating and cooling system is 10 or more years old (the "System age"
--                                    reading or the Home Health condenser age), the water heater is 10 or more
--                                    years old, the electrical panel is 25 or more years old, or a replacement
--                                    option was shown.
--   average ticket                   average sold amount of sold visits
--   checklist completion             required items done / required, from each visit's compliance score
--   calls coached                    visits the leader touched: a live message or guide-back during the call,
--                                    a leader score, or a leader note afterwards
-- Baseline: the company's own numbers from before the pilot, entered by a manager or admin
-- (tenants.settings.pilot.baseline). Nothing is assumed: until entered, the baseline is blank.

-- a number from text, or null (never an error on a typo)
create or replace function private.num(p text) returns numeric
language sql immutable as $$ select case when p ~ '^\s*-?\d+(\.\d+)?\s*$' then p::numeric end $$;

create or replace function private.visit_facts(p_tenant uuid, p_team uuid, p_from timestamptz, p_to timestamptz)
returns table (id uuid, team_id uuid, started_at timestamptz, opportunity boolean, sold boolean, amount numeric,
               req integer, done integer, coached boolean)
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
           or exists (select 1 from notes n where n.interaction_id = i.id and n.member_id is distinct from i.member_id)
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
           count(f.id) filter (where f.coached) coached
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
        'calls_coached', coached) order by wk_from) from wk), '[]'::jsonb),
    'pilot_total', (select jsonb_build_object('visits', count(*), 'opportunity_calls', count(*) filter (where opportunity),
        'close_rate', case when count(*) filter (where opportunity) > 0 then round((count(*) filter (where opportunity and sold))::numeric * 100 / count(*) filter (where opportunity), 1) end,
        'avg_ticket', round(avg(amount) filter (where sold and amount is not null)),
        'checklist_pct', case when sum(req) > 0 then round(sum(done)::numeric * 100 / sum(req), 1) end,
        'calls_coached', count(*) filter (where coached))
      from private.visit_facts(p_tenant, p_team, coalesce((select (p->>'start')::date::timestamp at time zone (select tz from tz) from pilot), now() - make_interval(weeks => greatest(1, least(coalesce(p_weeks, 8), 26)))), now() + interval '1 minute'))
  )
$$;
revoke all on function private.scoreboard(uuid, uuid, integer) from public, anon, authenticated;

-- Console. A pod leader sees their own pod (always, whatever they ask for); managers, admins and analysts see
-- the whole company or any pod of it. Techs and other companies: refused.
create or replace function public.pilot_scoreboard(p_weeks integer default 8, p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t uuid := p_team;
begin
  if not (private.is_leader() or coalesce(private.my_role(), '') = 'analyst') then raise exception 'leaders only' using errcode = '42501'; end if;   -- coalesce: a non-member has no role
  if private.my_role() = 'lead' then t := private.my_team(); if t is null then raise exception 'no pod' using errcode = '42501'; end if; end if;
  if t is not null and not exists (select 1 from teams where id = t and tenant_id = private.my_tenant()) then raise exception 'no such pod' using errcode = '42501'; end if;
  return private.scoreboard(private.my_tenant(), t, p_weeks);
end $$;
revoke all on function public.pilot_scoreboard(integer, uuid) from public, anon;
grant execute on function public.pilot_scoreboard(integer, uuid) to authenticated;

-- Managers and admins enter the company's own pre-pilot numbers and the pilot start date.
-- p_baseline: {close_rate, avg_ticket, checklist_pct, calls_coached_per_week, source, period}; blanks stay blank.
create or replace function public.set_pilot_baseline(p_baseline jsonb, p_start date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b jsonb := '{}'::jsonb; k text;
begin
  if coalesce(private.my_role(), '') not in ('manager', 'admin') then raise exception 'managers and admins only' using errcode = '42501'; end if;
  foreach k in array array['close_rate', 'avg_ticket', 'checklist_pct', 'calls_coached_per_week'] loop
    if p_baseline ? k and jsonb_typeof(p_baseline->k) = 'number' and (p_baseline->>k)::numeric >= 0
       and (k not in ('close_rate', 'checklist_pct') or (p_baseline->>k)::numeric <= 100) then
      b := b || jsonb_build_object(k, (p_baseline->>k)::numeric);
    end if;
  end loop;
  foreach k in array array['source', 'period'] loop
    if p_baseline ? k and jsonb_typeof(p_baseline->k) = 'string' and length(trim(p_baseline->>k)) > 0 then b := b || jsonb_build_object(k, left(trim(p_baseline->>k), 200)); end if;
  end loop;
  b := b || jsonb_build_object('updated_at', now(), 'updated_by', (select full_name from members where id = private.my_member()));
  update tenants set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{pilot}',
      coalesce(settings->'pilot', '{}'::jsonb) || jsonb_build_object('baseline', b) || case when p_start is null then '{}'::jsonb else jsonb_build_object('start', p_start) end)
   where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
  values (private.my_tenant(), 'settings.pilot_baseline_set', 'tenants', private.my_tenant()::text, jsonb_build_object('baseline', b, 'start', p_start));
  return b;
end $$;
revoke all on function public.set_pilot_baseline(jsonb, date) from public, anon;
grant execute on function public.set_pilot_baseline(jsonb, date) to authenticated;
