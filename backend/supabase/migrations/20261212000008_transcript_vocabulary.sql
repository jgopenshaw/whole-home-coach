-- Whole-Home Coach: transcript vocabulary (upgrade 11, 2026-12-12)
-- Words the transcription engine should listen for: brands the company installs, its membership plan and offer
-- names, its own job words. Kept in tenants.settings.vocabulary (a JSON array of strings).
-- Pod leaders, managers and admins set it from the leader console (Settings > Transcript vocabulary); everyone
-- in the company can read it (techs see it read-only); no one can read another company's.
-- The recording function reads it with the service key and adds trade terms (recording/vocab.ts).

create or replace function public.set_vocabulary(p_terms text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare clean text[];
begin
  if private.my_tenant() is null or not private.is_leader() then
    raise exception 'pod leaders, managers and admins only' using errcode = '42501';
  end if;
  -- one term per entry (commas, semicolons and line breaks split), trimmed, 2 to 60 characters, with a letter,
  -- duplicates dropped ignoring case (first spelling kept), at most 200
  select coalesce(array_agg(t order by n), '{}') into clean from (
    select distinct on (lower(t)) t, n from (
      select btrim(regexp_replace(x, '\s+', ' ', 'g')) t, row_number() over () n
        from unnest(coalesce(p_terms, '{}')) u(e), regexp_split_to_table(e, '[\r\n,;]+') x
    ) a where length(t) between 2 and 60 and t ~ '[A-Za-z]' order by lower(t), n
  ) b;
  if array_length(clean, 1) > 200 then clean := clean[1:200]; end if;
  update tenants set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{vocabulary}', to_jsonb(clean))
   where id = private.my_tenant();
  insert into events (tenant_id, type, entity, entity_id, payload)
  values (private.my_tenant(), 'settings.vocabulary_set', 'tenants', private.my_tenant()::text,
          jsonb_build_object('by', private.my_member(), 'terms', coalesce(array_length(clean, 1), 0)));
  return to_jsonb(clean);
end $$;
revoke all on function public.set_vocabulary(text[]) from public, anon;
grant execute on function public.set_vocabulary(text[]) to authenticated;

create or replace function public.get_vocabulary() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select settings->'vocabulary' from tenants where id = private.my_tenant()), '[]'::jsonb)
$$;
revoke all on function public.get_vocabulary() from public, anon;
grant execute on function public.get_vocabulary() to authenticated;
