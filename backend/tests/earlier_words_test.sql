-- Upgrade 30: their words on a follow-up or rehash call. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
-- tech A's visit on job 4401, with what the Question Engine captured
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into interactions (id, client_ref, track, status, started_at, customer_ref, field_data) values
  ('e0000000-0000-4000-8000-000000000001', 'ew-1', 'sales', 'completed', now() - interval '3 days', 'job:4401',
   '{"job":{"id":"4401"},"qe":{"v":1,"priority":"My mom being okay in the heat","contract":"agreed","pains":[{"topic":"comfort","quote":"like an oven by five","person":"your mom"}]}}'),
  ('e0000000-0000-4000-8000-000000000002', 'ew-2', 'sales', 'completed', now() - interval '10 days', 'job:4401',
   '{"job":{"id":"4401"},"qe":{"v":1,"priority":"older visit","pains":[]}}'),
  ('e0000000-0000-4000-8000-000000000003', 'ew-3', 'sales', 'completed', now() - interval '1 days', 'job:4402', '{"job":{"id":"4402"}}');
-- tech B (another pod, same company) cannot read the visit itself, but gets the words for the rehash call
set request.jwt.sub = '00000000-0000-0000-0000-0000000000b2';
do $$ declare w jsonb; begin
  if exists (select 1 from interactions where id = 'e0000000-0000-4000-8000-000000000001') then raise exception 'setup: tech B should not see the visit'; end if;
  w := public.earlier_words('job:4401', null);
  if w->>'priority' <> 'My mom being okay in the heat' or w->>'contract' <> 'agreed' or w->'pains'->0->>'quote' <> 'like an oven by five' then raise exception 'earlier words wrong: %', w; end if;
  if w ? 'field_data' or w ? 'customer_ref' or w ? 'member_id' or (select count(*) from jsonb_object_keys(w)) <> 4 then raise exception 'LEAK: more than the words: %', w; end if;
  if public.earlier_words('job:4401', 'e0000000-0000-4000-8000-000000000001')->>'priority' <> 'older visit' then raise exception 'exclude the current visit'; end if;
  if public.earlier_words('job:4402', null) is not null then raise exception 'a visit without captured words returns nothing'; end if;
  if public.earlier_words('', null) is not null or public.earlier_words(null, null) is not null then raise exception 'empty reference returns nothing'; end if;
end $$;
-- another company gets nothing
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin if public.earlier_words('job:4401', null) is not null then raise exception 'LEAK: another company reads their words'; end if; end $$;
-- someone not on any team gets nothing
set request.jwt.sub = '00000000-0000-0000-0000-0000000000d1';
do $$ begin if public.earlier_words('job:4401', null) is not null then raise exception 'LEAK: a stranger reads their words'; end if; end $$;
reset role;
-- never in the learning store
do $$ begin
  perform learning.export_interaction('e0000000-0000-4000-8000-000000000001');
  if exists (select 1 from learning.interactions li where li::text like '%My mom being okay%') or exists (select 1 from learning.transcript t where t::text like '%My mom being okay%') then raise exception 'LEAK: their words in the learning store'; end if;
end $$;
select 'ALL EARLIER WORDS TESTS PASSED';
