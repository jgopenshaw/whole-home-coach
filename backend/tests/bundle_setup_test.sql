-- 0.48.0: bundles and bonuses. Who can set them, what is turned away, and that they stay in the company.
-- Run after admin_console_test.sql (uses its people). Fails loudly on a leak.
\set ON_ERROR_STOP 1
insert into private.platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000f9', 'owner') on conflict do nothing;
create temp table good as select '{"projects":[{"id":"sys","name":"System replacement","trade":"hvac","price":"size","amount":0,"finding":"hvac","base":true,"counts":true,"giveaway":false,"on":true},
  {"id":"ins","name":"Attic insulation to R-38","trade":"insulation","price":"sqft","amount":2,"finding":"ins","base":true,"counts":true,"giveaway":false,"on":true},
  {"id":"wh","name":"High-efficiency water heater","trade":"plumbing","price":"flat","amount":3200,"finding":"wh","base":true,"counts":true,"giveaway":false,"on":true},
  {"id":"wt","name":"Whole-home water treatment","trade":"water","price":"flat","amount":4500,"finding":"water","base":true,"counts":true,"giveaway":false,"on":true},
  {"id":"duct","name":"Duct cleaning","trade":"air","price":"flat","amount":900,"finding":"dust","base":true,"counts":true,"giveaway":true,"on":true},
  {"id":"panel","name":"Electrical panel replacement","trade":"electrical","price":"flat","amount":0,"finding":"elec","base":true,"counts":true,"giveaway":false,"on":false}],
  "bonuses":[{"id":"b_filter","name":"Air filtration upgrade","type":"product","value":800,"tier":1,"group":"","finding":"filter","per":"system","project":"","on":true},
  {"id":"b_duct","name":"Duct cleaning","type":"service","value":900,"tier":2,"group":"A","finding":"dust","per":"once","project":"duct","on":true},
  {"id":"b_water","name":"Drinking water system","type":"product","value":600,"tier":2,"group":"A","finding":"nowater","per":"once","project":"","on":true},
  {"id":"b_labor","name":"Extended labor warranty","type":"warranty","value":1000,"tier":3,"group":"","finding":"always","per":"once","project":"","on":true},
  {"id":"b_surge","name":"Whole-home surge protector","type":"product","value":395,"tier":3,"group":"","finding":"nosurge","per":"once","project":"","on":true}],
  "tiers":3,"days":30,"rebates":[{"id":"r_before","name":"Utility rebate, paid to us","amount":500,"how":"before"},
  {"id":"r_check","name":"Utility rebate, by check","amount":500,"how":"check"}],
  "sys":{"2":11000,"3":12000,"4":13000,"5":14000,"2.5":11500,"3.5":12500},"stage":{"single":1,"twoStage":1.25,"variable":1.45},"finance":{"months":60,"apr":0,"label":"0% for 60 months"},"design":{"outdoor":110,"indoor":75,"attic":145,"ductAttic":15,"ductOther":5}}'::jsonb as d;
grant select on good to authenticated;
set role authenticated;

-- pod leaders, salespeople, techs and people signed in without a membership cannot set the company's; a company admin cannot set the platform's
do $$ declare u text; begin
  foreach u in array array['00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000f9'] loop
    perform set_config('request.jwt.sub', u, true);
    begin perform public.set_bundle_setup((select d from good)); raise exception 'LEAK: % set the bundles', u;
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.sub', '00000000-0000-0000-0000-0000000000f1', true);
  begin perform public.set_platform_default('bundle_setup', (select d from good)); raise exception 'LEAK: a company admin set the platform setup';
  exception when insufficient_privilege then null; end;
end $$;

-- the company admin saves them; bad input is turned away; no direct edits; the change is logged
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';
do $$ declare g jsonb := (select d from good); bad jsonb; begin
  if public.set_bundle_setup(g) <> g then raise exception 'saved wrong'; end if;
  foreach bad in array array[
    '[]'::jsonb, '{}'::jsonb, g - 'projects', g - 'bonuses', g - 'rebates', g - 'tiers', g - 'days', g - 'sys', g - 'stage', g - 'finance', g - 'design',
    g || '{"note":"x"}', jsonb_set(g, '{tiers}', '0'), jsonb_set(g, '{tiers}', '6'), jsonb_set(g, '{tiers}', '2'), -- a bonus sits in tier 3
    jsonb_set(g, '{days}', '0'), jsonb_set(g, '{days}', '1.5'), jsonb_set(g, '{projects}', '{}'), jsonb_set(g, '{projects,0}', '5'),
    jsonb_set(g, '{projects,0,id}', '"ins"'), jsonb_set(g, '{projects,0,id}', '"A <b>"'), jsonb_set(g, '{projects,0,id}', 'null'),
    jsonb_set(g, '{projects,0,name}', '" "'), jsonb_set(g, '{projects,0,name}', to_jsonb(repeat('x', 81))), g #- '{projects,0,on}',
    jsonb_set(g, '{projects,0,note}', '"x"'), jsonb_set(g, '{projects,0,trade}', '"roof"'), jsonb_set(g, '{projects,0,price}', '"hour"'),
    jsonb_set(g, '{projects,0,finding}', '"age"'), jsonb_set(g, '{projects,0,finding}', 'null'), jsonb_set(g, '{projects,0,amount}', '-1'),
    jsonb_set(g, '{projects,0,amount}', '"5"'), jsonb_set(g, '{projects,0,giveaway}', '"yes"'), jsonb_set(g, '{bonuses,0,value}', '-1'),
    jsonb_set(g, '{bonuses,0,type}', '"gift"'), jsonb_set(g, '{bonuses,0,group}', '"D"'), jsonb_set(g, '{bonuses,0,group}', 'null'),
    jsonb_set(g, '{bonuses,0,per}', '"home"'), jsonb_set(g, '{bonuses,0,project}', 'null'), jsonb_set(g, '{bonuses,0,tier}', '1.5'),
    jsonb_set(g, '{rebates,0,how}', '"later"'), jsonb_set(g, '{rebates,0,amount}', 'null'), jsonb_set(g, '{sys,big}', '5', true),
    jsonb_set(g, '{sys,11}', '5', true), jsonb_set(g, '{sys,3}', '-5'), jsonb_set(g, '{stage,single}', '0'), g #- '{stage,single}',
    jsonb_set(g, '{finance,months}', '0'), jsonb_set(g, '{finance,label}', '""'), g #- '{finance,apr}', jsonb_set(g, '{design,outdoor}', '"hot"')] loop
    begin perform public.set_bundle_setup(bad); raise exception 'BAD SETUP SAVED: %', bad;
    exception when invalid_parameter_value then null; end;
  end loop;
  if public.bundle_setup()->'company' <> g then raise exception 'a refused save changed the setup'; end if;
  begin update tenants set bundle_setup = '{}' where id = '11111111-0000-0000-0000-000000000001'; if found then raise exception 'direct edit went through'; end if;
  exception when insufficient_privilege then null; end;
  if not exists (select 1 from events where type = 'settings.bundle_setup_set' and payload->'setup' = g) then raise exception 'not logged'; end if;
end $$;

-- a tech in the company reads them; another company does not, and its own do not change ours
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if public.bundle_setup()#>>'{company,days}' <> '30' then raise exception 'a tech does not see the company setup'; end if;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f3';
do $$ begin
  if public.bundle_setup()->>'company' is not null then raise exception 'LEAK: another company sees the setup'; end if;
  perform public.set_bundle_setup((select jsonb_set(d, '{days}', '20') from good));
end $$;

-- the platform's setup reaches every company and leaves the company's own alone
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f9';
do $$ begin
  perform public.set_platform_default('bundle_setup', (select jsonb_set(d, '{days}', '11') from good));
  begin perform public.set_platform_default('bundle_setup', '{"projects":[]}'); raise exception 'bad platform setup saved';
  exception when invalid_parameter_value then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-0000000000f1';
do $$ declare r jsonb := public.bundle_setup(); begin
  if r#>>'{company,days}' <> '30' or r#>>'{platform,days}' <> '11' then raise exception 'wrong setup: %', r; end if;
  if public.set_bundle_setup(null) is not null then raise exception 'restore returned a value'; end if;
  if public.bundle_setup()->>'company' is not null then raise exception 'restore failed'; end if;
end $$;

-- signed out: nothing
reset role; set role anon;
do $$ begin
  begin perform public.bundle_setup(); raise exception 'LEAK: anonymous read the setup'; exception when insufficient_privilege then null; end;
  begin perform public.set_bundle_setup(null); raise exception 'LEAK: anonymous set the setup'; exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from platform_defaults;
update tenants set bundle_setup = null;
delete from private.platform_admins;
select 'ALL BUNDLE SETUP TESTS PASSED';
