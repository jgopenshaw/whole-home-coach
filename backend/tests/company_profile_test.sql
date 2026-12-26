-- Expert in the Room, PR 2: company details for templates. Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values ('11111111-0000-0000-0000-000000000001', null, 'mgr@x.com', 'Morgan Manager', 'manager') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'mgr@x.com') on conflict do nothing;
set role authenticated;
-- a tech cannot change them, directly or through the function; a tech can ask for a missing one
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  begin perform public.set_company_profile('{"company_name":"Sneaky"}'); raise exception 'LEAK: a tech changed the company details';
  exception when insufficient_privilege then null; end;
  if not public.ask_company_detail('price_range_typical') then raise exception 'the ask was not logged'; end if;
  if public.ask_company_detail('price_range_typical') then raise exception 'asked twice in a day counted twice'; end if;
  begin perform public.ask_company_detail('salary'); raise exception 'asked for something that is not a detail';
  exception when invalid_parameter_value then null; end;
  if exists (select 1 from public.company_detail_asks()) then raise exception 'LEAK: a tech sees the asks'; end if;
end $$;
-- the manager sees the ask, then saves; bad input is turned away
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare r jsonb; begin
  if (select n from public.company_detail_asks() where key = 'price_range_typical') is distinct from 1 then raise exception 'the manager does not see the ask'; end if;
  r := public.set_company_profile('{"company_name":"  Sample Co  ","proof_points":["4.9 stars"," ","25 years"],"lead_sources":[{"name":"Retail partner","partner":true},{"name":"Website"}],"price_range_low":"$9,000"}');
  if r->>'company_name' <> 'Sample Co' or r->'proof_points' <> '["4.9 stars","25 years"]'
     or r->'lead_sources'->0 <> '{"name":"Retail partner","partner":true}' or r->'lead_sources'->1->>'partner' <> 'false'
     or r->>'price_range_typical' <> '' or r->>'updated_at' is null then
    raise exception 'saved wrong: %', r;
  end if;
  if exists (select 1 from public.company_detail_asks()) then raise exception 'asks from before the save still show'; end if;
  begin perform public.set_company_profile('{"salary":"x"}'); raise exception 'an unknown detail was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_company_profile(jsonb_build_object('company_name', repeat('x', 121))); raise exception 'a long name was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_company_profile('{"proof_points":"not a list"}'); raise exception 'a bad list was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_company_profile('{"lead_sources":[{"name":"Web","partner":"yes"}]}'); raise exception 'a bad lead source was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_company_profile('{"company_name":5}'); raise exception 'a number was saved as text';
  exception when invalid_parameter_value then null; end;
  -- a direct edit of the row is refused
  begin update tenants set company_profile = '{}' where id = '11111111-0000-0000-0000-000000000001'; if found then raise exception 'direct edit went through'; end if;
  exception when insufficient_privilege then null; end;
  if not exists (select 1 from events where type = 'settings.company_profile_set') then raise exception 'not logged'; end if;
end $$;
-- everyone in the company reads them (the phones need them); another company does not
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if (select company_profile->>'company_name' from tenants where id = '11111111-0000-0000-0000-000000000001') is distinct from 'Sample Co' then raise exception 'the tech cannot read the details'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from tenants where id = '11111111-0000-0000-0000-000000000001') then raise exception 'LEAK: another company reads the details'; end if;
  if (select company_profile from tenants where id = private.my_tenant()) <> '{}'::jsonb then raise exception 'another company changed'; end if;
  if exists (select 1 from public.company_detail_asks()) then raise exception 'LEAK: another company sees the asks'; end if;
end $$;
reset role;
select 'ALL COMPANY PROFILE TESTS PASSED';
