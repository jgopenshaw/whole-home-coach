-- Whole-Home Coach: the top rung of the ladder is called "fix" (0.43.0; it was "tie").
-- Company questions may use rung "fix". One saved or sent as "tie" is kept and saved as "fix": the apps read both.
-- No table changes. Safe to run twice.
create or replace function public.set_question_library(p_lib jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare h jsonb := coalesce(p_lib->'hidden', '[]'::jsonb);
        a jsonb := coalesce(p_lib->'added', '[]'::jsonb);
        x jsonb;
        out jsonb;
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  if jsonb_typeof(h) <> 'array' or jsonb_typeof(a) <> 'array' then raise exception 'hidden and added must be lists' using errcode = '22023'; end if;
  if jsonb_array_length(h) > 500 then raise exception 'at most 500 hidden questions' using errcode = '22023'; end if;
  if jsonb_array_length(a) > 200 then raise exception 'at most 200 company questions' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(h) loop
    if jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 60 then raise exception 'a hidden id is not valid' using errcode = '22023'; end if;
  end loop;
  for x in select * from jsonb_array_elements(a) loop
    if jsonb_typeof(x) <> 'object'
       or char_length(btrim(coalesce(x->>'text', ''))) not between 1 and 160
       or coalesce(x->>'id', '') !~ '^co\.[a-z0-9-]{1,40}$'
       or coalesce(x->>'stage', '') not in ('frame','situation','ladder','uncover','outcome','qualify','summary','inspect','reframe','present','commit','turnover','objection','followup')
       or coalesce(x->>'topic', '') not in ('general','any','system','comfort','dust','bills','household','repairs','noise','think','price','quotes','spouse','timing','skeptic','wait')
       or coalesce(x->>'track', '') not in ('sales','tech','both')
       or (x->>'rung' is not null and x->>'rung' not in ('facts','effect','future','fix','tie')) then
      raise exception 'a company question is not valid: %', left(coalesce(x->>'text', ''), 80) using errcode = '22023';
    end if;
  end loop;
  if p_lib ? 'learn' and jsonb_typeof(p_lib->'learn') <> 'boolean' then raise exception 'learn must be true or false' using errcode = '22023'; end if;
  out := jsonb_build_object('hidden', h, 'learn', coalesce((p_lib->>'learn')::boolean, true),
    'added', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'stage', e->>'stage', 'topic', e->>'topic', 'rung', case when e->>'rung' = 'tie' then to_jsonb('fix'::text) else e->'rung' end, 'track', e->>'track',
                        'text', btrim(e->>'text'), 'fit', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(coalesce(e->'fit', '[]')) f
                                                                     where f in ('driver','socializer','relater','analytical','ready','disengaged')), '[]'::jsonb)) order by n)
                        from jsonb_array_elements(a) with ordinality u(e, n)), '[]'::jsonb),
    'updated_at', now());
  update tenants set question_library = out where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.question_library_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'hidden', jsonb_array_length(h), 'added', jsonb_array_length(a), 'learn', out->'learn'));
  return out;
end $$;
revoke all on function public.set_question_library(jsonb) from public, anon;
grant execute on function public.set_question_library(jsonb) to authenticated;
