-- Whole-Home Coach: per-company switch for outside AI providers (Part 20).
-- Some companies do not allow their data to go to an outside AI provider. With outside_ai = false the server
-- functions never send that company's audio, transcripts or visit records to Claude or Deepgram:
--   no post-call summary or follow-up draft, no post-call review, no coach drafts, no server transcription
--   and no transcript clean-up. Audio is still stored; the phone's on-device transcript and the rule-based
--   coaching still work; the company can be switched on later.
-- Default true: the company agreed to the AI features in its agreement. If a function cannot read the
-- setting, it treats the company as switched off.
-- To switch a company off (Supabase SQL editor):
--   update public.tenants set outside_ai = false where slug = 'the-company-slug';
alter table public.tenants add column if not exists outside_ai boolean not null default true;
comment on column public.tenants.outside_ai is
  'false = never send this company''s data to outside AI providers (Claude, Deepgram). Set per the customer agreement.';

-- The summary sweep skips companies with outside AI off (it would otherwise try them again and again).
create or replace function private.followup_due(p_limit integer default 4) returns table (interaction_id uuid)
language sql stable security definer set search_path = public as $$
  select i.id from interactions i
    join tenants t on t.id = i.tenant_id and t.outside_ai
   where i.status = 'completed'
     and coalesce(i.ended_at, i.updated_at) between now() - interval '3 days' and now() - interval '5 minutes'
     and not exists (select 1 from insights x where x.interaction_id = i.id and x.kind = 'summary' and x.source = 'ai')
     and (select count(*) from model_runs m where m.interaction_id = i.id and m.task = 'post_call_summary' and not m.ok) < 3
   order by coalesce(i.ended_at, i.updated_at)
   limit greatest(1, least(p_limit, 20))
$$;

-- Only the operator changes it (Supabase SQL editor or the service key), never a signed-in company admin:
-- it follows the customer agreement, not an in-app setting.
create or replace function private.guard_outside_ai() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if new.outside_ai is distinct from old.outside_ai and not private.is_server() then
    raise exception 'outside_ai is set by the operator per the customer agreement' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_outside_ai on public.tenants;
create trigger guard_outside_ai before update on public.tenants for each row execute function private.guard_outside_ai();
