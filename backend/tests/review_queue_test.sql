-- Upgrade 16: review queue and the daily review email. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
-- six finished visits for Tech A (Pod A) in the last day, one older
insert into interactions (id, client_ref, track, status, started_at, ended_at, external_job_id) values
  ('e0000000-0000-4000-8000-000000000001', 'rq-1', 'tech', 'completed', now() - interval '6 hours', now() - interval '5 hours 50 minutes', 'J1'),   -- safety
  ('e0000000-0000-4000-8000-000000000002', 'rq-2', 'tech', 'completed', now() - interval '5 hours', now() - interval '4 hours 50 minutes', 'J2'),   -- lowest score
  ('e0000000-0000-4000-8000-000000000003', 'rq-3', 'tech', 'completed', now() - interval '4 hours', now() - interval '3 hours 50 minutes', 'J3'),   -- missed required
  ('e0000000-0000-4000-8000-000000000004', 'rq-4', 'tech', 'completed', now() - interval '3 hours', now() - interval '2 hours 50 minutes', 'J4'),   -- best (leader scored)
  ('e0000000-0000-4000-8000-000000000006', 'rq-6', 'csr',  'completed', now() - interval '2 hours', now() - interval '1 hour 50 minutes', 'J6'),    -- fine call, under 85
  ('e0000000-0000-4000-8000-000000000005', 'rq-5', 'tech', 'completed', now() - interval '3 days', now() - interval '3 days', 'J5');               -- too old for a day
reset role;
insert into scores (interaction_id, tenant_id, scorecard, total, max, scored_by, items)
  select v.iid::uuid, i.tenant_id, v.sc, v.total, 100, v.by, v.items::jsonb from (values
  ('e0000000-0000-4000-8000-000000000001', 'tech_visit', 80, 'rule', null),
  ('e0000000-0000-4000-8000-000000000001', 'compliance', 90, 'rule', '{"req":10,"done":9}'),
  ('e0000000-0000-4000-8000-000000000002', 'tech_visit', 60, 'rule', null),
  ('e0000000-0000-4000-8000-000000000002', 'tech_visit', 41, 'transcript', null),               -- the full recording's score wins over the phone's
  ('e0000000-0000-4000-8000-000000000002', 'compliance', 100, 'rule', '{"req":10,"done":10}'),
  ('e0000000-0000-4000-8000-000000000003', 'tech_visit', 88, 'rule', null),
  ('e0000000-0000-4000-8000-000000000003', 'compliance', 50, 'rule', '{"req":10,"done":6}'),
  ('e0000000-0000-4000-8000-000000000004', 'tech_visit', 70, 'rule', null),
  ('e0000000-0000-4000-8000-000000000004', 'leader', 96, 'leader', null),                       -- the leader's score wins over every other
  ('e0000000-0000-4000-8000-000000000004', 'compliance', 100, 'rule', '{"req":10,"done":10}'),
  ('e0000000-0000-4000-8000-000000000006', 'compliance', 80, 'rule', '{"req":10,"done":10}')) v(iid, sc, total, by, items)
  join interactions i on i.id = v.iid::uuid;
insert into insights (interaction_id, tenant_id, kind, source, payload) select id, tenant_id, 'summary', 'ai', '{"headline":"CO at the furnace","safety_flags":["CO 35 ppm at the furnace"]}'
  from interactions where client_ref = 'rq-1';
-- Lead A's queue
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare q jsonb; ids text; begin
  q := public.review_queue(1);
  if (q->>'visits')::int < 5 then raise exception 'expected at least 5 visits in the day: %', q->>'visits'; end if;
  if jsonb_array_length(q->'review') <> 3 then raise exception 'not 3 to review: %', q->'review'; end if;
  if q->'review'->0->>'id' <> 'e0000000-0000-4000-8000-000000000001' or q->'review'->0->>'why' not like 'Safety: CO 35 ppm%' then raise exception 'safety not first: %', q->'review'; end if;
  if q->'review'->1->>'id' <> 'e0000000-0000-4000-8000-000000000002' or (q->'review'->1->>'score')::int <> 41 or q->'review'->1->>'scored_by' <> 'transcript' then raise exception 'lowest score (from the full recording) not second: %', q->'review'; end if;
  if q->'review'->2->>'id' <> 'e0000000-0000-4000-8000-000000000003' or (q->'review'->2->>'missed_required')::int <> 4 then raise exception 'most missed not third: %', q->'review'; end if;
  select string_agg(x->>'id', ',') into ids from jsonb_array_elements(q->'review') x;
  if (select count(distinct x->>'id') from jsonb_array_elements(q->'review') x) <> 3 then raise exception 'a call picked twice: %', ids; end if;
  if q->'praise'->>'id' <> 'e0000000-0000-4000-8000-000000000004' or (q->'praise'->>'score')::int <> 96 then raise exception 'praise wrong: %', q->'praise'; end if;
  if (q->'praise'->>'reviewed')::boolean is not true then raise exception 'leader score not counted as reviewed'; end if;
  if (q->'review'->0->>'reviewed')::boolean then raise exception 'unreviewed call marked reviewed'; end if;
  if (q->'checklist'->>'required')::int < 50 then raise exception 'checklist completion misses a track: %', q->'checklist'; end if;
  if q::text ~* '(karen|alvarez|480-555)' then raise exception 'LEAK: customer details in the queue'; end if;
end $$;
-- spare places: with the safety call reviewed away, the CSR call under 85 fills a place
reset role; delete from insights where interaction_id = 'e0000000-0000-4000-8000-000000000001';
update scores set total = 95 where interaction_id = 'e0000000-0000-4000-8000-000000000001' and scorecard = 'tech_visit';
update scores set items = '{"req":10,"done":10}' where interaction_id = 'e0000000-0000-4000-8000-000000000001' and scorecard = 'compliance';
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare q jsonb; begin
  q := public.review_queue(1);
  if q->'review'->2->>'id' <> 'e0000000-0000-4000-8000-000000000006' or q->'review'->2->>'why' not like 'Score under 85%' then raise exception 'spare place not filled with a call under 85: %', q->'review'; end if;
  if jsonb_array_length(public.review_queue(7)->'review') <> 3 or (public.review_queue(7)->>'visits')::int < (q->>'visits')::int + 1 then raise exception 'week queue wrong'; end if;
end $$;
-- a tech has no queue; another pod's leader and another company cannot ask for Pod A's; nobody signed in gets the digest
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin perform public.review_queue(1); raise exception 'LEAK: tech read the queue'; exception when insufficient_privilege then null; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin perform public.review_queue(1, 'aaaaaaaa-0000-0000-0000-00000000000a'); raise exception 'LEAK: other company read the queue'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.digest_data(null); raise exception 'LEAK: digest callable by a user'; exception when insufficient_privilege then null; end $$;
do $$ begin perform private.review_queue('aaaaaaaa-0000-0000-0000-00000000000a', now() - interval '1 day', now()); raise exception 'LEAK: private queue callable'; exception when insufficient_privilege then null; end $$;
reset role;
-- the digest: one entry per pod with a leader, for a day in the company's time zone
do $$ declare d jsonb; e jsonb; begin
  d := public.digest_data(((now() - interval '5 hours') at time zone 'America/Phoenix')::date);
  select x into e from jsonb_array_elements(d) x where x->>'team' = 'Pod A';
  if e is null or e->'leaders'->0->>'email' <> 'lead.a@x.com' or e->>'tz' <> 'America/Phoenix' then raise exception 'digest has no Pod A leader: %', d; end if;
  if jsonb_array_length(e->'queue'->'review') < 1 then raise exception 'digest queue empty: %', e; end if;
  -- an empty day: the pod is listed with 0 visits (the function sends no email for it)
  d := public.digest_data('2001-01-01');
  select x into e from jsonb_array_elements(d) x where x->>'team' = 'Pod A';
  if (e->'queue'->>'visits')::int <> 0 then raise exception 'empty day not empty: %', e; end if;
end $$;
select 'ALL REVIEW QUEUE TESTS PASSED';
