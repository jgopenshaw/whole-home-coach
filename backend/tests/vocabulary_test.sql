-- Upgrade 11: transcript vocabulary. Run after rls_test.sql.
-- Pod leaders (and managers and admins) can set it, cleaned; techs can read it but not set it;
-- companies cannot see or change each other's; signed-out visitors cannot call either function.
\set ON_ERROR_STOP 1
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';   -- Lead A, company 1
do $$ declare v jsonb; begin
  v := set_vocabulary(array['Comfort Club, Gold Plan', '  bryant  evolution ', 'BRYANT EVOLUTION', 'x', '1234', 'Smart Vent;Pure Air']);
  if v <> '["Comfort Club", "Gold Plan", "bryant evolution", "Smart Vent", "Pure Air"]'::jsonb then
    raise exception 'vocabulary not cleaned as expected: %', v; end if;
  if get_vocabulary() <> v then raise exception 'leader cannot read back the list'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';   -- Tech A, company 1: reads, cannot set
do $$ begin
  if jsonb_array_length(get_vocabulary()) <> 5 then raise exception 'tech cannot read the company list'; end if;
  begin perform set_vocabulary(array['Tech Word']); raise exception 'LEAK: a tech set the vocabulary';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';   -- admin of company 2
do $$ begin
  if get_vocabulary() <> '[]'::jsonb then raise exception 'LEAK: company 2 sees company 1 vocabulary'; end if;
  perform set_vocabulary(array['Other Co Word']);
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if get_vocabulary() ? 'Other Co Word' then raise exception 'LEAK: company 2 changed company 1 vocabulary'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000dead';   -- signed in, not on any Team page
do $$ begin
  begin perform set_vocabulary(array['Stranger']); raise exception 'LEAK: a non-member set a vocabulary';
  exception when insufficient_privilege then null; end;
  if get_vocabulary() <> '[]'::jsonb then raise exception 'LEAK: a non-member read a vocabulary'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform get_vocabulary(); raise exception 'LEAK: signed-out visitor read a vocabulary';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from events where type = 'settings.vocabulary_set') <> 2 then raise exception 'each change should log an event'; end if;
end $$;
select 'ALL VOCABULARY TESTS PASSED';
