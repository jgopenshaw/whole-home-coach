-- Whole-Home Coach: their words on a follow-up or rehash call (upgrade 30).
-- During a visit the phone saves, in interactions.field_data.qe, what the Question Engine captured: the homeowner's #1
-- priority and pains in their own words, who they affect, and whether they agreed up front (right company, right
-- solution, fair price). A later call on the same job (often by someone else, such as inside sales) opens with those
-- words: "When we met, you said ...". Visits are only readable by the employee, their pod leader, managers and admins,
-- so this function returns just those words from the latest earlier visit on the job, for anyone active in the same
-- company. Nothing else about the visit, and nothing across companies. Company data: never in the learning store.
create or replace function public.earlier_words(p_customer_ref text, p_exclude uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'priority', i.field_data->'qe'->>'priority',
           'contract', i.field_data->'qe'->>'contract',
           'pains', coalesce(i.field_data->'qe'->'pains', '[]'::jsonb),
           'at', i.started_at)
    from interactions i
   where private.my_tenant() is not null
     and i.tenant_id = private.my_tenant()
     and coalesce(p_customer_ref, '') <> ''
     and i.customer_ref = p_customer_ref
     and (p_exclude is null or i.id <> p_exclude)
     and jsonb_typeof(i.field_data->'qe') = 'object'
   order by i.started_at desc
   limit 1
$$;
revoke all on function public.earlier_words(text, uuid) from public;
grant execute on function public.earlier_words(text, uuid) to authenticated;
