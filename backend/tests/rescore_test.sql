-- Upgrade 12: only the server writes transcript scores; the visit list shows the best score
-- (leader, then full recording, then the phone). Run after rls_test.sql (uses Tech A's visit v-1).
\set ON_ERROR_STOP 1
create temp table v as select id from interactions where client_ref = 'v-1';
grant select on v to authenticated, service_role;
delete from scores where interaction_id in (select id from v);   -- start clean (rls_test leaves a leader score here)

set role authenticated;
-- Tech A (the visit's employee): the phone's own score yes; transcript, AI and leader scores no
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
insert into scores (interaction_id, scorecard, total, max, scored_by) select id, 'tech_visit', 60, 100, 'rule' from v;
do $$ begin
  begin insert into scores (interaction_id, scorecard, total, max, scored_by) select id, 'tech_visit', 99, 100, 'transcript' from v;
        raise exception 'LEAK: a phone wrote a transcript score'; exception when insufficient_privilege then null; end;
  begin insert into scores (interaction_id, scorecard, total, max, scored_by) select id, 'tech_visit', 99, 100, 'ai' from v;
        raise exception 'LEAK: a phone wrote an AI score'; exception when insufficient_privilege then null; end;
  begin insert into scores (interaction_id, scorecard, total, max, scored_by) select id, 'tech_visit', 99, 100, 'leader' from v;
        raise exception 'LEAK: a tech wrote a leader score on their own visit'; exception when insufficient_privilege then null; end;
  -- techs have no update rule on scores, and the trigger refuses it anyway: either way the row must stay the phone's
  begin update scores set scored_by = 'transcript' where interaction_id = (select id from v) and scored_by = 'rule';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from scores where interaction_id = (select id from v) and scored_by = 'transcript') then
    raise exception 'LEAK: a phone turned its score into a transcript score'; end if;
  begin insert into priorities (interaction_id, topic, weight, rank, source) select id, 'comfort', 9, 1, 'transcript' from v;
        raise exception 'LEAK: a phone wrote transcript priorities'; exception when insufficient_privilege then null; end;
end $$;
-- Lead A: a leader score yes; transcript scores no
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  begin insert into scores (interaction_id, scorecard, total, max, scored_by) select id, 'tech_visit', 99, 100, 'transcript' from v;
        raise exception 'LEAK: a leader wrote a transcript score'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- the server (service role) writes the transcript score and priorities
set role service_role;
insert into scores (interaction_id, scorecard, total, max, tier, scored_by) select id, 'tech_visit', 74, 100, 'Developing', 'transcript' from v;
insert into priorities (interaction_id, topic, weight, rank, source) select id, 'comfort', 4.5, 1, 'transcript' from v;
reset role;
-- best score order: transcript beats the phone ...
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if (select score from interaction_list where id = (select id from v)) <> 74 then raise exception 'transcript score should beat the phone score'; end if;
  if (select score_by from interaction_list where id = (select id from v)) <> 'transcript' then raise exception 'score_by should be transcript'; end if;
end $$;
-- ... and the leader's own score beats both
insert into scores (interaction_id, scorecard, total, max, scored_by) select id, 'leader', 81, 100, 'leader' from v;   -- the console saves it like this
do $$ begin
  if (select score from interaction_list where id = (select id from v)) <> 81 then raise exception 'leader score should come first'; end if;
end $$;
-- another company cannot see the visit's scores at all
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from scores where interaction_id = (select id from v)) then raise exception 'LEAK: other company sees scores'; end if;
  begin perform rescore_input((select id from v)); raise exception 'LEAK: a user called rescore_input'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role service_role;
do $$ begin
  if rescore_input((select id from v))->'interaction'->>'track' is null then raise exception 'rescore_input should return the visit for the server'; end if;
end $$;
reset role;
select 'ALL RESCORE TESTS PASSED';
