-- Whole-Home Coach: post-call summary and follow-up draft (upgrade 15, functions/followup)
-- Summaries live in public.insights (kind 'summary' and 'communication', source 'ai'). insights are never
-- exported to the AI learning store (learning.export_interaction), so the customer's first name and the
-- follow-up text stay with the company.

create index if not exists insights_kind_source on public.insights (interaction_id, kind, source);

-- AI-written rows are the server's: nobody signed in can write, change or forge one (the tech can't edit
-- the AI summary). The same guard already protects AI and transcript scores and priorities.
drop trigger if exists guard_writer on public.insights;
create trigger guard_writer before insert or update or delete on public.insights for each row execute function private.guard_score_writer();

-- Finished visits that still have no summary: the sweep writes them (no recording, or the first try failed).
-- Gives up on a visit after 3 failed tries. Service key only.
create or replace function private.followup_due(p_limit integer default 4) returns table (interaction_id uuid)
language sql stable security definer set search_path = public as $$
  select i.id from interactions i
   where i.status = 'completed'
     and coalesce(i.ended_at, i.updated_at) between now() - interval '3 days' and now() - interval '5 minutes'
     and not exists (select 1 from insights x where x.interaction_id = i.id and x.kind = 'summary' and x.source = 'ai')
     and (select count(*) from model_runs m where m.interaction_id = i.id and m.task = 'post_call_summary' and not m.ok) < 3
   order by coalesce(i.ended_at, i.updated_at)
   limit greatest(1, least(p_limit, 20))
$$;
revoke all on function private.followup_due(integer) from public, anon, authenticated;
create or replace function public.followup_due(p_limit integer default 4) returns table (interaction_id uuid)
language sql stable security definer set search_path = public as $$ select * from private.followup_due(p_limit) $$;
revoke all on function public.followup_due(integer) from public, anon, authenticated;
grant execute on function public.followup_due(integer) to service_role;

-- The employee sent the follow-up from their own phone (text or email) or copied it. Records how, when,
-- and the words as sent if they edited the draft. The employee who owns the visit, or their leader.
create or replace function public.mark_followup_sent(p_interaction uuid, p_channel text, p_text text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r insights;
begin
  if not (private.owns_interaction(p_interaction) or (private.is_leader() and private.can_see_interaction(p_interaction))) then
    raise exception 'not your visit' using errcode = '42501';
  end if;
  if p_channel not in ('text', 'email', 'copied') then raise exception 'channel must be text, email or copied' using errcode = '22023'; end if;
  update insights set payload = payload || jsonb_build_object('status', 'sent', 'channel', p_channel, 'sent_at', now(), 'sent_by', private.my_member())
       || case when p_text is not null and p_text is distinct from coalesce(payload->>'text', '') and p_text is distinct from coalesce(payload->>'email_body', '')
               then jsonb_build_object('sent_text', left(p_text, 4000), 'edited', true) else '{}'::jsonb end
   where id = (select id from insights where interaction_id = p_interaction and kind = 'communication' and source = 'ai' order by id desc limit 1)
   returning * into r;
  if r.id is not null then
    insert into events (tenant_id, type, entity, entity_id, interaction_id, payload)
    values (r.tenant_id, 'followup.sent', 'insights', r.id::text, p_interaction, jsonb_build_object('channel', p_channel, 'edited', coalesce((r.payload->>'edited')::boolean, false)));
  end if;
  return case when r.id is null then null else r.payload end;
end $$;
revoke all on function public.mark_followup_sent(uuid, text, text) from public, anon;
grant execute on function public.mark_followup_sent(uuid, text, text) to authenticated;
