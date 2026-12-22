-- 0.34.0: the admin console. Platform defaults (platform admins only) and each company's own Home Health checks.
-- Run after rls_test.sql (same scratch database).
\set ON_ERROR_STOP 1
insert into members (tenant_id, team_id, email, full_name, role) values
  ('11111111-0000-0000-0000-000000000001', null, 'adm.a@x.com', 'Avery Admin', 'admin'),
  ('11111111-0000-0000-0000-000000000001', null, 'plat.a@x.com', 'Pat Platform', 'platform'),
  ('22222222-0000-0000-0000-000000000002', null, 'adm.c@x.com', 'Casey Admin', 'admin') on conflict do nothing;
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1', 'adm.a@x.com'), ('00000000-0000-0000-0000-0000000000f2', 'plat.a@x.com'),
  ('00000000-0000-0000-0000-0000000000f3', 'adm.c@x.com'), ('00000000-0000-0000-0000-0000000000f9', 'owner@x.com') on conflict do nothing;
-- the platform owner is added from the SQL editor (no app path)
insert into private.platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000f9', 'owner') on conflict do nothing;
set role authenticated;

-- ---------- platform defaults ----------
-- a company admin, a tech, and even a member with the role 'platform' cannot set them
do $$ declare u text; begin
  foreach u in array array['00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000f2'] loop
    perform set_config('request.jwt.sub', u, true);
    if public.is_platform_admin() then raise exception 'LEAK: % is a platform admin', u; end if;
    begin perform public.set_platform_default('ai_principles', to_jsonb('x'::text)); raise exception 'LEAK: % set a platform default', u;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
-- nobody can add themselves to the platform admin list or write the defaults directly
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  begin insert into private.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000f1'); raise exception 'LEAK: added self as platform admin';
  exception when insufficient_privilege then null; end;
  begin insert into platform_defaults (key, value) values ('ai_principles', '"x"'); raise exception 'LEAK: direct write to platform defaults';
  exception when insufficient_privilege then null; end;
end $$;
-- the platform owner sets them; bad input is turned away
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f9';
do $$ declare r jsonb; begin
  if not public.is_platform_admin() then raise exception 'the owner is not a platform admin'; end if;
  r := public.set_platform_default('hh_catalog', '{"sections":{"hvac":{"w":35,"fields":{"rla":{"hide":true},"age":{"l":"Outdoor unit age"}},"custom":[{"k":"c_drain","l":"Condensate drain clear","t":"pf","roles":"both","o":[{"v":"fail","l":"Fail","d":10,"t":"Condensate drain blocked"}]}]}}}');
  if r->'sections'->'hvac'->>'w' <> '35' or r->>'updated_at' is null then raise exception 'saved wrong: %', r; end if;
  perform public.set_platform_default('ai_avoid_phrases', '["Act now before it is too late"]');
  perform public.set_platform_default('ai_principles', to_jsonb('Lead with care.'::text));
  begin perform public.set_platform_default('hh_catalog', '{"sections":{"kitchen":{}}}'); raise exception 'unknown section saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_platform_default('hh_catalog', '{"sections":{"hvac":{"custom":[{"k":"Robert; drop","l":"x","t":"num"}]}}}'); raise exception 'bad key saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_platform_default('hh_catalog', '{"sections":{"hvac":{"fields":{"age":{"rules":[[">",15,500,"x"]]}}}}}'); raise exception 'points over 100 saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_platform_default('hh_catalog', '{"sections":{"hvac":{"w":250}}}'); raise exception 'weight over 100 saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_platform_default('ai_avoid_phrases', jsonb_build_array(repeat('x', 121))); raise exception 'long phrase saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_platform_default('company_facts', '"x"'); raise exception 'unknown key saved';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.platform_log) < 3 then raise exception 'platform changes not logged'; end if;
end $$;
set role authenticated;

-- every signed-in user reads the platform defaults (the phones need them), in any company
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare r jsonb; begin
  r := public.hh_catalog();
  if r->'platform'->'sections'->'hvac'->>'w' <> '35' or (r->>'company') is not null then raise exception 'other company does not see the platform default: %', r; end if;
end $$;

-- ---------- the company's own checks ----------
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';   -- a tech
do $$ begin
  begin perform public.set_hh_catalog('{"sections":{"air":{"w":5}}}'); raise exception 'LEAK: a tech changed the checks';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';   -- the company admin
do $$ declare r jsonb; begin
  r := public.set_hh_catalog('{"sections":{"air":{"w":5,"order":["fCond","fType"],"fields":{"blower":{"roles":"tech"},"fType":{"o":{"washable":{"d":4,"t":"Washable filter"}}}}}}}');
  if r->'sections'->'air'->>'w' <> '5' then raise exception 'saved wrong: %', r; end if;
  begin perform public.set_hh_catalog('{"sections":{"air":{"fields":{"blower":{"roles":"everyone"}}}}}'); raise exception 'bad roles saved';
  exception when invalid_parameter_value then null; end;
  begin update tenants set hh_catalog = '{}' where id = '11111111-0000-0000-0000-000000000001'; if found then raise exception 'direct edit went through'; end if;
  exception when insufficient_privilege then null; end;
  if not exists (select 1 from events where type = 'settings.hh_catalog_set') then raise exception 'not logged'; end if;
end $$;
-- the tech in the same company reads the company checks; the other company does not see them
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ declare r jsonb; begin
  r := public.hh_catalog();
  if r->'company'->'sections'->'air'->>'w' <> '5' or (r->>'platform') is null then raise exception 'tech does not see the company checks: %', r; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f3';   -- the other company's admin
do $$ declare r jsonb; begin
  r := public.hh_catalog();
  if (r->>'company') is not null then raise exception 'LEAK: another company sees the checks: %', r; end if;
  perform public.set_hh_catalog('{"sections":{"wh":{"w":20}}}');
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  if (public.hh_catalog()->'company'->'sections') ? 'wh' then raise exception 'LEAK: the other company changed ours'; end if;
  -- reset to the platform default
  if public.set_hh_catalog(null) is not null then raise exception 'reset returned a value'; end if;
  if (public.hh_catalog()->>'company') is not null then raise exception 'reset failed'; end if;
end $$;
-- signed out: nothing
reset role; set role anon;
do $$ begin
  begin perform public.hh_catalog(); raise exception 'LEAK: anonymous read the checks';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from platform_defaults;
update tenants set hh_catalog = null;
delete from private.platform_admins;
select 'ALL ADMIN CONSOLE TESTS PASSED';
