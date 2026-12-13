-- Whole-Home Coach: approved company facts and the "don't say" list for the AI (Part 22).
--   ai_company_facts  the approved customer-facing facts (history, reviews, partners, licenses, guarantees,
--                     offers), at most 8,000 characters. The AI makes claims about the company only from these;
--                     none = no claims.
--   ai_avoid_phrases  phrases the company never uses with customers, at most 50 of 120 characters each, no
--                     repeats (case ignored). Every AI avoids them; the follow-up email check flags them.
-- Company configuration only: internal rules (discount limits, pay) do not belong here, and none of it is
-- customer data or part of the AI learning store. Managers and admins of the company set them in the console.
alter table public.tenants add column if not exists ai_company_facts text
  check (ai_company_facts is null or char_length(ai_company_facts) <= 8000);
alter table public.tenants add column if not exists ai_avoid_phrases text[] not null default '{}'
  check (cardinality(ai_avoid_phrases) <= 50);
comment on column public.tenants.ai_company_facts is 'Approved customer-facing facts the AI may state; null = none.';
comment on column public.tenants.ai_avoid_phrases is 'Phrases the company never uses with customers; the AI avoids them.';

create or replace function public.set_ai_company(p_facts text, p_avoid text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare f text := nullif(btrim(coalesce(p_facts, '')), '');
        a text[];
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  if char_length(f) > 8000 then raise exception 'facts too long: at most 8,000 characters' using errcode = '22001'; end if;
  if exists (select 1 from unnest(coalesce(p_avoid, '{}')) x where char_length(btrim(x)) > 120) then
    raise exception 'a phrase is too long: at most 120 characters each' using errcode = '22001';
  end if;
  select coalesce(array_agg(x order by n), '{}') into a from (
    select distinct on (lower(btrim(x))) btrim(x) as x, n
      from unnest(coalesce(p_avoid, '{}')) with ordinality u(x, n)
     where btrim(coalesce(x, '')) <> ''
     order by lower(btrim(x)), n) s;
  if cardinality(a) > 50 then raise exception 'at most 50 phrases' using errcode = '22023'; end if;
  update tenants set ai_company_facts = f, ai_avoid_phrases = a where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.ai_company_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'facts_chars', coalesce(char_length(f), 0), 'phrases', cardinality(a)));
  return jsonb_build_object('facts', f, 'avoid', to_jsonb(a));
end $$;
revoke all on function public.set_ai_company(text, text[]) from public, anon;
grant execute on function public.set_ai_company(text, text[]) to authenticated;

-- Like the principles: a direct edit of the tenants row cannot change them, only set_ai_company (checked and logged).
create or replace function private.guard_ai_principles() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if (new.ai_principles is distinct from old.ai_principles
      or new.ai_company_facts is distinct from old.ai_company_facts
      or new.ai_avoid_phrases is distinct from old.ai_avoid_phrases) and not private.is_server() then
    raise exception 'use set_ai_principles or set_ai_company to change the AI settings' using errcode = '42501';
  end if;
  return new;
end $$;
