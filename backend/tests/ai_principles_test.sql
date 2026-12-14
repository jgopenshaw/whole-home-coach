-- Part 21: the company's AI guiding principles. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
set role authenticated;
-- a manager writes the company's own principles
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  if public.set_ai_principles('  We fix it right the first time. We never sell what a home does not need.  ') <> 'We fix it right the first time. We never sell what a home does not need.' then raise exception 'not trimmed or not saved'; end if;
  if (select ai_principles from tenants where id = private.my_tenant()) not like 'We fix it right%' then raise exception 'not readable by the company'; end if;
  begin perform public.set_ai_principles(repeat('x', 12001)); raise exception 'too long accepted';
  exception when string_data_right_truncation then null; end;
end $$;
-- the pod's lead and tech read them, but cannot change them (not even by editing the row)
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if (select ai_principles from tenants) not like 'We fix it right%' then raise exception 'tech cannot read the principles'; end if;
  begin perform public.set_ai_principles('x'); raise exception 'LEAK: tech changed the principles'; exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin perform public.set_ai_principles('x'); raise exception 'LEAK: lead changed the principles'; exception when insufficient_privilege then null; end $$;
-- another company's admin: sees none of it, and their save only touches their own company; a direct row edit is refused
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from tenants where ai_principles like 'We fix it right%') then raise exception 'LEAK: other company reads the principles'; end if;
  perform public.set_ai_principles('Other company text');
  begin update tenants set ai_principles = 'sneaky' where id = private.my_tenant(); raise exception 'LEAK: principles changed without the function';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select ai_principles from tenants where slug = 'pilot') not like 'We fix it right%' then raise exception 'other company overwrote ours'; end if;
  if (select ai_principles from tenants where slug = 'other') <> 'Other company text' then raise exception 'other company save lost'; end if;
end $$;
-- blank goes back to the built-in default; every change is logged
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin if public.set_ai_principles('   ') is not null then raise exception 'blank should mean the default'; end if; end $$;
reset role;
do $$ begin
  if (select ai_principles from tenants where slug = 'pilot') is not null then raise exception 'not back to the default'; end if;
  if (select count(*) from events where type = 'settings.ai_principles_set') < 3 then raise exception 'changes not logged'; end if;
end $$;
update tenants set ai_principles = null where slug = 'other';
-- Part 22: approved facts and the don't-say list
set role authenticated; set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare r jsonb; begin
  r := public.set_ai_company('  Licensed for heating and cooling, plumbing and electrical.  ', array['We''ll beat anyone''s price', ' we''ll BEAT anyone''s price ', '', 'I understand', 'What can we do to earn your business?']);
  if r->>'facts' <> 'Licensed for heating and cooling, plumbing and electrical.' then raise exception 'facts not trimmed: %', r; end if;
  if jsonb_array_length(r->'avoid') <> 3 or r->'avoid'->>0 <> 'We''ll beat anyone''s price' then raise exception 'phrases not cleaned (blank dropped, repeat ignoring case dropped, order kept): %', r->'avoid'; end if;
  begin perform public.set_ai_company(repeat('x', 8001)); raise exception 'facts too long accepted'; exception when string_data_right_truncation then null; end;
  begin perform public.set_ai_company('ok', array[repeat('y', 121)]); raise exception 'phrase too long accepted'; exception when string_data_right_truncation then null; end;
  begin perform public.set_ai_company('ok', (select array_agg('phrase ' || g) from generate_series(1, 51) g)); raise exception '51 phrases accepted'; exception when invalid_parameter_value then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if (select ai_company_facts from tenants) not like 'Licensed%' then raise exception 'lead cannot read the facts'; end if;
  begin perform public.set_ai_company('x'); raise exception 'LEAK: lead changed the facts'; exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin begin perform public.set_ai_company('x'); raise exception 'LEAK: tech changed the facts'; exception when insufficient_privilege then null; end; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from tenants where ai_company_facts like 'Licensed%') then raise exception 'LEAK: other company reads the facts'; end if;
  begin update tenants set ai_avoid_phrases = '{sneaky}' where id = private.my_tenant(); raise exception 'LEAK: phrases changed without the function';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from events where type = 'settings.ai_company_set') < 1 then raise exception 'facts change not logged'; end if;
  if (select ai_company_facts from tenants where slug = 'other') is not null then raise exception 'other company changed'; end if;
end $$;
-- not in the learning store: the learning schema has no column that could hold them
do $$ begin if exists (select 1 from information_schema.columns where table_schema = 'learning' and column_name in ('ai_company_facts', 'ai_avoid_phrases', 'ai_principles')) then raise exception 'LEAK: AI settings in the learning store'; end if; end $$;
update tenants set ai_company_facts = null, ai_avoid_phrases = '{}' where slug = 'pilot';
select 'ALL AI PRINCIPLES TESTS PASSED';
