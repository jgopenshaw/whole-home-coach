-- Whole-Home Coach: the company's guiding principles for its AI (Part 21, functions/_shared/principles.ts).
-- Each company can write its own (at most 12,000 characters): its values, how its customers decide, how it leads
-- them, its own proof points. Every AI that writes or judges (summary and follow-up, follow-up email, call review,
-- coach drafts) builds on them without reciting them. Null = the built-in default. The communication method and
-- the ethics rules are fixed in code and always apply.
-- Company configuration only: no customer data, and not part of the AI learning store.
alter table public.tenants add column if not exists ai_principles text
  check (ai_principles is null or char_length(ai_principles) <= 12000);
comment on column public.tenants.ai_principles is
  'The company''s guiding principles for all its AI; null = the built-in default. Set in the leader console (managers and admins).';

-- Read: anyone in the company (the tenants row is already readable by its members).
-- Write: managers and admins of that company. Blank text goes back to the built-in default (the console also
-- sends blank when the built-in text is saved unchanged, so the company keeps getting later improvements).
create or replace function public.set_ai_principles(p_text text) returns text
language plpgsql security definer set search_path = public as $$
declare t text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then
    raise exception 'managers and admins only' using errcode = '42501';
  end if;
  if char_length(t) > 12000 then raise exception 'too long: at most 12,000 characters' using errcode = '22001'; end if;
  update tenants set ai_principles = t where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (private.my_tenant(), 'settings.ai_principles_set', 'tenants', private.my_tenant()::text,
            jsonb_build_object('by', private.my_member(), 'chars', coalesce(char_length(t), 0), 'default', t is null));
  return t;
end $$;
revoke all on function public.set_ai_principles(text) from public, anon;
grant execute on function public.set_ai_principles(text) to authenticated;

-- A company admin may edit the tenants row directly (admin_update policy); the principles go through
-- set_ai_principles only, so every change is checked and logged.
create or replace function private.guard_ai_principles() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.ai_principles is distinct from old.ai_principles and not private.is_server() then
    raise exception 'use set_ai_principles to change the AI guiding principles' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_ai_principles on public.tenants;
create trigger guard_ai_principles before update on public.tenants for each row execute function private.guard_ai_principles();
