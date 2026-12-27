-- 0.45.0 (the Prepare step): before a visit, the rep sees one or two weak questions from their last one.
-- The rescore function now keeps up to two of the employee's own weak questions with the discovery score (items.weak).
-- 1. A question can repeat something the homeowner said, so neither these nor the employee's best question go to the
--    learning store. Until now the best question was copied there with names removed; those copies are cleaned here.
-- 2. my_discovery() also returns each visit's weak questions, and the question prepared on the last two visits.
-- Safe to run twice.

-- A trigger on the learning store itself, so no later version of learning.export_interaction can bring the words back.
create or replace function learning.no_question_words() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if new.scorecard = 'discovery' and jsonb_typeof(new.items) = 'object' then
    new.items := (new.items - 'weak') #- '{best,text}';
  end if;
  return new;
end $$;
revoke all on function learning.no_question_words() from public;
drop trigger if exists no_question_words on learning.scores;
create trigger no_question_words before insert or update on learning.scores
  for each row execute function learning.no_question_words();

-- copies made before this update: the trigger takes the words out of each
update learning.scores set items = items where scorecard = 'discovery';

-- as in 20261220000023_discovery.sql, with 'weak' on each visit and 'picks'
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
  -- the question they prepared on their last two visits, and whether they asked it (the phone leaves out today's visit)
  picks as (
    select i.id, i.started_at, i.field_data->'prepare'->>'q' q, coalesce(i.field_data->'prepare'->'asked' = 'true'::jsonb, false) asked
      from interactions i
     where i.member_id = (select id from me) and coalesce(i.field_data->'prepare'->>'q', '') <> ''
       and i.started_at >= now() - make_interval(days => (select d from span))
     order by i.started_at desc limit 2),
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
                         'parts', items->'parts', 'best', items->'best', 'missed', items->'missed', 'weak', items->'weak') order by started_at desc) from cur), '[]'::jsonb),
    'picks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'started_at', started_at, 'q', q, 'asked', asked) order by started_at desc) from picks), '[]'::jsonb)
  ) end
$$;
revoke all on function public.my_discovery(integer) from public, anon;
grant execute on function public.my_discovery(integer) to authenticated;
