-- Upgrade 32: the discovery score on My calls and the scoreboard. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
-- tech A: two visits this month, one in the month before; tech B: one visit
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, started_at) values
  ('dd0000dd-0000-4000-8000-000000000001', 'disc-1', 'sales', 'completed', now() - interval '3 days'),
  ('dd0000dd-0000-4000-8000-000000000002', 'disc-2', 'tech', 'completed', now() - interval '9 days'),
  ('dd0000dd-0000-4000-8000-000000000003', 'disc-3', 'sales', 'completed', now() - interval '45 days');
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
insert into interactions (id, client_ref, track, status, started_at) values ('dd0000dd-0000-4000-8000-000000000004', 'disc-4', 'sales', 'completed', now() - interval '2 days');
reset role;
insert into scores (interaction_id, tenant_id, scorecard, total, max, tier, scored_by, items)
select i.id, i.tenant_id, 'discovery', v.total, 100, 'Solid discovery', 'transcript', v.items::jsonb
  from interactions i join (values
    ('disc-1', 80, '{"questions":10,"open":8,"habits":{"closed":2,"stacked":1},"must":[{"k":"system","asked":true},{"k":"bills","asked":false}],"parts":[{"key":"open","pts":16,"max":20}],"best":{"text":"What does a hot afternoon look like?"},"missed":[{"topic":"comfort","moment":{"at":"4:10"}}]}'),
    ('disc-2', 60, '{"questions":6,"open":3,"habits":{"closed":3},"must":[{"k":"bills","asked":false}],"parts":[]}'),
    ('disc-3', 40, '{"questions":4,"open":1,"habits":{"closed":4},"must":[],"parts":[]}'),
    ('disc-4', 90, '{"questions":9,"open":9,"habits":{},"must":[],"parts":[]}')) v(ref, total, items) on v.ref = i.client_ref;
-- tech A sees only their own: two calls this month, habits added up, the month before for the trend
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ declare d jsonb := public.my_discovery(30); begin
  if (d->>'calls')::int <> 2 or (d->>'avg')::int <> 70 or (d->>'avg_before')::int <> 40 then raise exception 'calls or averages wrong: %', d; end if;
  if (d->'habits'->>'closed')::int <> 5 or (d->'habits'->>'stacked')::int <> 1 then raise exception 'habits wrong: %', d->'habits'; end if;
  if (d->'missed_must'->>'bills')::int <> 2 then raise exception 'missed must-asks wrong: %', d->'missed_must'; end if;
  if (d->>'questions')::int <> 16 or (d->>'open')::int <> 11 then raise exception 'question counts wrong: %', d; end if;
  if jsonb_array_length(d->'visits') <> 2 or d->'visits'->0->'best'->>'text' <> 'What does a hot afternoon look like?' then raise exception 'visits wrong: %', d->'visits'; end if;
  if d::text like '%disc-4%' or (d->>'calls')::int > 2 then raise exception 'LEAK: another tech''s calls'; end if;
end $$;
-- someone not on any team gets nothing
set request.jwt.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin if public.my_discovery(30) is not null then raise exception 'LEAK: a stranger got discovery'; end if; end $$;
-- the scoreboard: the average discovery score of the company's visits this pilot
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare s jsonb := public.pilot_scoreboard(8, null); begin
  -- the pilot start may be today (set by scoreboard_test.sql), so count the weeks: all four visits are in the last 8 weeks
  if (select sum((w->>'discovery_calls')::int) from jsonb_array_elements(s->'weeks') w) <> 4 then raise exception 'weekly discovery calls wrong: %', s->'weeks'; end if;
  if not exists (select 1 from jsonb_array_elements(s->'weeks') w where (w->>'discovery_calls')::int > 0 and (w->>'discovery_avg')::int between 60 and 90) then raise exception 'no weekly discovery average: %', s->'weeks'; end if;
  if not (s->'pilot_total' ? 'discovery_avg') then raise exception 'no pilot discovery average'; end if;
end $$;
reset role;
select 'ALL DISCOVERY TESTS PASSED';
