-- Expert in the Room, PR 6: builder drafts shared through the database. Run after company_profile_test.sql
-- (same scratch database: Lead A a1, Tech A a2 and a manager e1 in company 1; Other Admin c1 in company 2).
\set ON_ERROR_STOP 1
set role authenticated;
-- a tech (sales rep) can neither save, delete nor list drafts
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  begin perform public.save_template_draft('tpl_x', 'sales', 'Sneaky', '{"steps":[]}', null); raise exception 'LEAK: a rep saved a draft';
  exception when insufficient_privilege then null; end;
  begin perform public.archive_template('tpl_x'); raise exception 'LEAK: a rep deleted a template';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.list_template_drafts()) then raise exception 'LEAK: a rep lists drafts'; end if;
end $$;
-- the lead saves a new template, then again from the rev they saw
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare r jsonb; r2 jsonb; begin
  r := public.save_template_draft('tpl_expert', 'sales', '  The Expert  ', '{"steps":[{"id":"x_arrive"}]}', null);
  if r->>'status' <> 'saved' or (r->>'rev')::int <> 1 then raise exception 'first save: %', r; end if;
  r2 := public.save_template_draft('tpl_expert', 'sales', 'The Expert', '{"steps":[{"id":"x_arrive"},{"id":"x_intro"}]}', 1);
  if r2->>'status' <> 'saved' or (r2->>'rev')::int <> 2 then raise exception 'second save: %', r2; end if;
  if (select name from process_templates where client_ref = 'tpl_expert') <> 'The Expert' then raise exception 'name not trimmed'; end if;
  if (select updated_by from process_templates where client_ref = 'tpl_expert') is distinct from private.my_member() then
    raise exception 'updated_by not set';
  end if;
  -- bad input is turned away
  begin perform public.save_template_draft('', 'sales', 'X', '{}', null); raise exception 'an empty id was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_template_draft('tpl_y', 'plumbing', 'X', '{}', null); raise exception 'a bad track was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_template_draft('tpl_y', 'sales', '   ', '{}', null); raise exception 'a blank name was saved';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_template_draft('tpl_y', 'sales', 'X', '[1]', null); raise exception 'a list was saved as a draft';
  exception when invalid_parameter_value then null; end;
  begin perform public.save_template_draft('tpl_y', 'sales', 'X', jsonb_build_object('big', repeat('x', 1500001)), null);
    raise exception 'a huge draft was saved';
  exception when invalid_parameter_value then null; end;
end $$;
-- the manager saves from an old rev: a conflict, with the lead's version and name; then keeps both or replaces
set request.jwt.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ declare r jsonb; begin
  r := public.save_template_draft('tpl_expert', 'sales', 'The Expert', '{"steps":[]}', 1);
  if r->>'status' <> 'conflict' or (r->>'rev')::int <> 2 or r->>'by' <> 'Lead A'
     or jsonb_array_length(r->'draft'->'steps') <> 2 or (r->>'archived')::boolean then
    raise exception 'expected a conflict: %', r;
  end if;
  if jsonb_array_length((select draft->'steps' from process_templates where client_ref = 'tpl_expert')) <> 2 then
    raise exception 'a refused save changed the draft';
  end if;
  -- a never-saved computer (null rev) is also refused once the row exists
  if public.save_template_draft('tpl_expert', 'sales', 'The Expert', '{"steps":[]}', null)->>'status' <> 'conflict' then
    raise exception 'a save from nowhere overwrote the draft';
  end if;
  r := public.save_template_draft('tpl_expert', 'sales', 'The Expert', '{"steps":[]}', 1, true);
  if r->>'status' <> 'saved' or (r->>'rev')::int <> 3 then raise exception 'keep mine failed: %', r; end if;
  if (select updated_by from process_templates where client_ref = 'tpl_expert') is distinct from private.my_member() then
    raise exception 'updated_by not the manager';
  end if;
  if (select by_name from public.list_template_drafts() where client_ref = 'tpl_expert')
     is distinct from (select full_name from members where id = private.my_member()) then
    raise exception 'the list does not say who changed it';
  end if;
end $$;
-- rev cannot be set by hand, and publishing moves it on too
set request.jwt.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ declare n int; begin
  update process_templates set rev = 99 where client_ref = 'tpl_expert';
  if (select rev from process_templates where client_ref = 'tpl_expert') <> 3 then raise exception 'rev set by hand'; end if;
  perform public.publish_process('tpl_expert', 'sales', 'The Expert', '{"steps":[{"id":"x_prepare"}]}');
  select rev into n from process_templates where client_ref = 'tpl_expert';
  if n <> 4 then raise exception 'publishing did not move rev on: %', n; end if;
  if public.save_template_draft('tpl_expert', 'sales', 'The Expert', '{"steps":[]}', 3)->>'status' <> 'conflict' then
    raise exception 'a save after someone published did not ask first';
  end if;
  -- delete: hidden but kept; logged; saving it again brings it back
  if public.archive_template('tpl_expert')->>'status' <> 'archived' then raise exception 'not archived'; end if;
  if not (select archived from process_templates where client_ref = 'tpl_expert') then raise exception 'archive flag'; end if;
  if not exists (select 1 from events where type = 'process.template_deleted') then raise exception 'delete not logged'; end if;
  if (select archived from public.list_template_drafts() where client_ref = 'tpl_expert') is not true then
    raise exception 'the list does not show it as deleted';
  end if;
  if public.archive_template('tpl_none')->>'status' <> 'missing' then raise exception 'archive of nothing'; end if;
  if public.save_template_draft('tpl_expert', 'sales', 'The Expert', '{"steps":[]}', 5)->>'status' <> 'saved' then
    raise exception 'could not save a deleted template';
  end if;
  if (select archived from process_templates where client_ref = 'tpl_expert') then
    raise exception 'saving a deleted template did not bring it back';
  end if;
end $$;
-- another company sees none of it and cannot touch it; the same id in its own company is its own row
set request.jwt.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare r jsonb; begin
  if exists (select 1 from public.list_template_drafts() where client_ref = 'tpl_expert') then raise exception 'LEAK: another company lists the draft'; end if;
  if exists (select 1 from process_templates where client_ref = 'tpl_expert' and tenant_id <> private.my_tenant()) then
    raise exception 'LEAK: another company reads the row';
  end if;
  if public.archive_template('tpl_expert')->>'status' <> 'missing' then raise exception 'LEAK: another company deleted it'; end if;
  r := public.save_template_draft('tpl_expert', 'sales', 'Theirs', '{"steps":[]}', null);
  if r->>'status' <> 'saved' or (r->>'rev')::int <> 1 then raise exception 'another company could not save its own: %', r; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from process_templates where client_ref = 'tpl_expert') <> 2 then raise exception 'the two companies share a row'; end if;
  if (select name from process_templates where client_ref = 'tpl_expert' and tenant_id = '11111111-0000-0000-0000-000000000001') <> 'The Expert' then
    raise exception 'LEAK: another company changed this one';
  end if;
end $$;
select 'ALL TEMPLATE DRAFT TESTS PASSED';
