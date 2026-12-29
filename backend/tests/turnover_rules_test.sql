-- 0.47.0: turnover rules. Who can set them, what is turned away, and that they stay in the company.
-- Run after admin_console_test.sql (uses its people). Fails loudly on a leak.
\set ON_ERROR_STOP 1
insert into private.platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000f9', 'owner') on conflict do nothing;
create temp table good as select '{"systems":{"wh_tank":{"age":7,"rating":"plan"},"softener":{"age":8,"rating":"plan"},"hvac":{"age":12,"rating":"plan"},
  "wh_tankless":{"age":12,"rating":"eye"},"panel":{"age":13,"rating":"eye"}},"repair_limit":3000,"limit_per":"repair"}'::jsonb as d;
grant select on good to authenticated;
set role authenticated;

-- techs and people signed in without a membership cannot set the company's; a company admin cannot set the platform's
do $$ declare u text; begin
  foreach u in array array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000f9'] loop
    perform set_config('request.jwt.sub', u, true);
    begin perform public.set_turnover_rules((select d from good)); raise exception 'LEAK: % set the turnover rules', u;
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.sub', '00000000-0000-0000-0000-0000000000f1', true);
  begin perform public.set_platform_default('turnover_rules', (select d from good)); raise exception 'LEAK: a company admin set the platform rules';
  exception when insufficient_privilege then null; end;
end $$;

-- the company admin saves them; bad input is turned away; no direct edits; the change is logged
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';
do $$ declare g jsonb := (select d from good); bad jsonb; begin
  if public.set_turnover_rules(g) <> g then raise exception 'saved wrong'; end if;
  foreach bad in array array[
    '[]'::jsonb, '{}'::jsonb, g - 'systems', g - 'repair_limit', g - 'limit_per', g || '{"note":"x"}',
    g #- '{systems,panel}', g #- '{systems,hvac,age}', jsonb_set(g, '{systems,boiler}', '{"age":9,"rating":"plan"}'),
    jsonb_set(g, '{systems,hvac,age}', '0'), jsonb_set(g, '{systems,hvac,age}', '61'), jsonb_set(g, '{systems,hvac,age}', '9.5'),
    jsonb_set(g, '{systems,hvac,age}', '"10"'), jsonb_set(g, '{systems,hvac,age}', 'null'),
    jsonb_set(g, '{systems,hvac,rating}', '"now"'), jsonb_set(g, '{systems,hvac,note}', '"x"'), jsonb_set(g, '{systems,hvac}', '5'),
    jsonb_set(g, '{repair_limit}', '0'), jsonb_set(g, '{repair_limit}', '100001'), jsonb_set(g, '{repair_limit}', '"3000"'),
    jsonb_set(g, '{limit_per}', '"visit"'), jsonb_set(g, '{limit_per}', 'null')] loop
    begin perform public.set_turnover_rules(bad); raise exception 'BAD RULES SAVED: %', bad;
    exception when invalid_parameter_value then null; end;
  end loop;
  if public.turnover_rules()->'company' <> g then raise exception 'a refused save changed the rules'; end if;
  begin update tenants set turnover_rules = '{}' where id = '11111111-0000-0000-0000-000000000001'; if found then raise exception 'direct edit went through'; end if;
  exception when insufficient_privilege then null; end;
  if not exists (select 1 from events where type = 'settings.turnover_rules_set' and payload->'rules' = g) then raise exception 'not logged'; end if;
end $$;

-- a tech in the company reads them; another company does not, and its own do not change ours
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if public.turnover_rules()#>>'{company,systems,hvac,age}' <> '12' then raise exception 'a tech does not see the company rules'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f3';
do $$ begin
  if public.turnover_rules()->>'company' is not null then raise exception 'LEAK: another company sees the rules'; end if;
  perform public.set_turnover_rules((select jsonb_set(d, '{systems,hvac,age}', '20') from good));
end $$;

-- the platform's rules reach every company and leave the company's own alone
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f9';
do $$ begin
  perform public.set_platform_default('turnover_rules', (select jsonb_set(d, '{systems,hvac,age}', '11') from good));
  begin perform public.set_platform_default('turnover_rules', '{"systems":{}}'); raise exception 'bad platform rules saved';
  exception when invalid_parameter_value then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';
do $$ declare r jsonb := public.turnover_rules(); begin
  if r#>>'{company,systems,hvac,age}' <> '12' or r#>>'{platform,systems,hvac,age}' <> '11' then raise exception 'wrong rules: %', r; end if;
  if public.set_turnover_rules(null) is not null then raise exception 'restore returned a value'; end if;
  if public.turnover_rules()->>'company' is not null then raise exception 'restore failed'; end if;
end $$;

-- signed out: nothing
reset role; set role anon;
do $$ begin
  begin perform public.turnover_rules(); raise exception 'LEAK: anonymous read the rules'; exception when insufficient_privilege then null; end;
  begin perform public.set_turnover_rules(null); raise exception 'LEAK: anonymous set the rules'; exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from platform_defaults;
update tenants set turnover_rules = null;
delete from private.platform_admins;
select 'ALL TURNOVER RULES TESTS PASSED';
