-- Upgrade 18: pilot scoreboard. Run after rls_test.sql (same scratch database).
-- Dates are the company's (America/Phoenix), not the server's: CI runs in UTC, which is a day ahead each evening in Arizona.
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
-- Tech B (Pod B) this week: 5 opportunity calls (2 sold), 2 visits that are not opportunities
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
insert into interactions (id, client_ref, track, status, started_at, outcome, sold_amount, field_data) values
  ('c0000000-0000-4000-8000-000000000001', 'sb-1', 'tech', 'completed', now() - interval '1 seconds', 'Sold today', 12850, '{"data":{"f_age":14}}'),                         -- system 14 years (number)
  ('c0000000-0000-4000-8000-000000000002', 'sb-2', 'tech', 'completed', now() - interval '2 seconds', 'Sold today', 617, '{"data":{"f_age":"11"}}'),                         -- 11 years (text)
  ('c0000000-0000-4000-8000-000000000003', 'sb-3', 'tech', 'completed', now() - interval '3 seconds', 'Follow-up scheduled', null, '{"data":{"f_age":"est. 12"}}'),         -- typo'd age, but a replacement was shown
  ('c0000000-0000-4000-8000-000000000005', 'sb-5', 'tech', 'completed', now() - interval '5 seconds', 'Follow-up scheduled', null, '{"data":{"__hh":{"d":{"wh":{"age":12}}}}}'),            -- water heater 12 years
  ('c0000000-0000-4000-8000-000000000006', 'sb-6', 'tech', 'completed', now() - interval '6 seconds', 'Tune-up only', null, '{"data":{"__hh":{"d":{"elec":{"age":30},"hvac@u1":{"age":3}}}}}'),  -- panel 30 years
  ('c0000000-0000-4000-8000-000000000004', 'sb-4', 'tech', 'completed', now() - interval '4 seconds', 'Tune-up only', null, '{"data":{"f_age":4}}'),                         -- young system: not an opportunity
  ('c0000000-0000-4000-8000-000000000007', 'sb-7', 'tech', 'completed', now() - interval '7 seconds', 'Tune-up only', null, '{"data":{"__hh":{"d":{"elec":{"age":20},"wh":"broken"}}}}');  -- panel 20, odd data: not one
insert into options (interaction_id, position, title, price) values ('c0000000-0000-4000-8000-000000000003', 0, 'Replace the system', 12850);
reset role;
insert into scores (interaction_id, tenant_id, scorecard, total, max, scored_by, items) select id, tenant_id, 'compliance', 90, 100, 'rule', '{"req":10,"done":9}' from interactions where client_ref like 'sb-%';
insert into notes (interaction_id, tenant_id, member_id, kind, text) select 'c0000000-0000-4000-8000-000000000003', tenant_id, id, 'coaching', 'Good recovery on price' from members where email = 'mgr@x.com';
-- the manager sees Pod B's week; no baseline yet
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare s jsonb; w jsonb; begin
  s := public.pilot_scoreboard(4, 'bbbbbbbb-0000-0000-0000-00000000000b');
  if jsonb_array_length(s->'weeks') <> 4 then raise exception 'expected 4 weeks: %', s->'weeks'; end if;
  w := s->'weeks'->3;
  if (w->>'current')::boolean is not true then raise exception 'last week is not the current one'; end if;
  if extract(isodow from (w->>'week_of')::date) <> 1 then raise exception 'weeks should start on Monday: %', w->>'week_of'; end if;
  if (w->>'visits')::int <> 7 then raise exception 'visits wrong: %', w; end if;
  if (w->>'opportunity_calls')::int <> 5 or (w->>'sold')::int <> 2 or (w->>'close_rate')::numeric <> 40 then raise exception 'opportunity calls or close rate wrong: %', w; end if;
  if (w->>'avg_ticket')::int <> 6734 then raise exception 'average ticket wrong: %', w; end if;
  if (w->>'checklist_pct')::numeric <> 90 or (w->>'calls_coached')::int <> 1 then raise exception 'checklist or coached wrong: %', w; end if;
  if s->'baseline' <> '{}'::jsonb then raise exception 'baseline should be empty until entered: %', s->'baseline'; end if;
  -- the manager enters the company's numbers; junk and impossible values are dropped
  perform public.set_pilot_baseline('{"close_rate":38,"avg_ticket":4100,"checklist_pct":"lots","calls_coached_per_week":-3,"source":"Sales report from the field service system","period":"Jul-Sep 2026"}', (now() at time zone 'America/Phoenix')::date);
  s := public.pilot_scoreboard(4, null);
  if (s->'baseline'->>'close_rate')::numeric <> 38 or s->'baseline' ? 'checklist_pct' or s->'baseline' ? 'calls_coached_per_week' or s->'baseline'->>'source' <> 'Sales report from the field service system' then raise exception 'baseline wrong: %', s->'baseline'; end if;
  if coalesce(s->'baseline'->>'updated_by', '') = '' then raise exception 'who entered it not saved'; end if;
  perform public.set_pilot_baseline('{"close_rate":140}');
  if (public.pilot_scoreboard(4, null)->'baseline') ? 'close_rate' then raise exception 'a close rate over 100 was kept'; end if;
  perform public.set_pilot_baseline('{"close_rate":38,"avg_ticket":4100,"source":"Sales report from the field service system","period":"Jul-Sep 2026"}', (now() at time zone 'America/Phoenix')::date);
  s := public.pilot_scoreboard(4, null);
  if s->>'pilot_start' <> (now() at time zone 'America/Phoenix')::date::text then raise exception 'pilot start not saved'; end if;
  if (s->'pilot_total'->>'opportunity_calls')::int < 5 then raise exception 'pilot total missing: %', s->'pilot_total'; end if;
end $$;
reset role;
do $$ begin if not exists (select 1 from events where type = 'settings.pilot_baseline_set') then raise exception 'baseline change not logged'; end if; end $$;
-- a lead only ever sees their own pod, a tech nothing, and only managers or admins set the baseline
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare s jsonb; begin
  s := public.pilot_scoreboard(4, 'bbbbbbbb-0000-0000-0000-00000000000b');   -- asks for Pod B, gets Pod A
  if (s->'weeks'->3->>'avg_ticket')::int = 6734 then raise exception 'LEAK: lead saw another pod'; end if;
  begin perform public.set_pilot_baseline('{"close_rate":99}'); raise exception 'LEAK: lead set the baseline';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ begin perform public.pilot_scoreboard(4); raise exception 'LEAK: tech read the scoreboard'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.set_pilot_baseline('{"close_rate":99}'); raise exception 'LEAK: tech set the baseline'; exception when insufficient_privilege then null; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare s jsonb; begin
  s := public.pilot_scoreboard(4);
  if (s->'baseline') ? 'close_rate' then raise exception 'LEAK: other company sees the baseline'; end if;
  if (s->'pilot_total'->>'visits')::int <> 0 then raise exception 'LEAK: other company sees visits'; end if;
  begin perform public.pilot_scoreboard(4, 'bbbbbbbb-0000-0000-0000-00000000000b'); raise exception 'LEAK: other company read a pod';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000dead';
do $$ begin perform public.pilot_scoreboard(4); raise exception 'LEAK: a stranger read the scoreboard'; exception when insufficient_privilege then null; end $$;
reset role;
select 'ALL SCOREBOARD TESTS PASSED';
