-- Whole-Home Coach: Supabase Realtime as a third live-link path, private to each company (2026-12-11)
-- The phone and the console join a PRIVATE broadcast channel named  whlive:<company id>:<pod-code hash>.
-- Realtime checks these rules on realtime.messages before letting anyone join, receive or send:
-- only signed-in, active members of that company. Anyone else (another company, a signed-out visitor
-- with the public anon key) is refused. The messages themselves stay sealed with the pod code (AES-GCM),
-- so Supabase never sees their content, and nothing is stored: broadcast is not written to any table.
-- Pod leaders and techs of one company share the channel per pod code; the pod code still decides who can read.
do $$ begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages not found: skipping live-link channel rules (not a Supabase database)';
    return;
  end if;
  execute 'drop policy if exists whlive_company_receive on realtime.messages';
  execute 'drop policy if exists whlive_company_send on realtime.messages';
  execute $p$
    create policy whlive_company_receive on realtime.messages for select to authenticated
    using (
      realtime.messages.extension = 'broadcast'
      and split_part(realtime.topic(), ':', 1) = 'whlive'
      and split_part(realtime.topic(), ':', 2) = (select private.my_tenant())::text
    )$p$;
  execute $p$
    create policy whlive_company_send on realtime.messages for insert to authenticated
    with check (
      realtime.messages.extension = 'broadcast'
      and split_part(realtime.topic(), ':', 1) = 'whlive'
      and split_part(realtime.topic(), ':', 2) = (select private.my_tenant())::text
    )$p$;
end $$;
