-- Whole-Home Coach: score every visit again from the full recording (upgrade 12, 2026-12-12)
-- The server function "rescore" scores a visit with the same rules the apps use (generated from their shared
-- files) after each full transcript, when the phone finishes a visit, and when a leader presses "Score again".
--   scores.scored_by     adds 'transcript' (scored by the server from the full recording)
--   priorities.source    adds 'transcript'
-- Who may write which scores (a database trigger, so it holds whatever the row-level policies allow):
--   rule (the phone's own score)      the visit's employee or a leader (unchanged)
--   leader                            leaders only (before: the visit's own tech could write a "leader" score)
--   transcript, ai                    the server only (service role)
-- The visit list shows the best score: the leader's own, then the full-recording score, then the phone's.

alter table public.scores drop constraint if exists scores_scored_by_check;
alter table public.scores add constraint scores_scored_by_check check (scored_by in ('rule','ai','leader','transcript'));
alter table public.priorities drop constraint if exists priorities_source_check;
alter table public.priorities add constraint priorities_source_check check (source in ('rule','ai','employee','transcript'));

create or replace function private.is_server() returns boolean
language sql stable as $$ select current_user in ('service_role', 'postgres', 'supabase_admin') $$;

-- runs as the caller (not security definer), so current_user is who is writing: service_role for the server
create or replace function private.guard_score_writer() returns trigger
language plpgsql security invoker set search_path = public as $$
declare who text := case when tg_table_name = 'scores' then 'scored_by' else 'source' end;
        newv text; oldv text;
begin
  if private.is_server() then return coalesce(new, old); end if;
  newv := case when tg_op = 'DELETE' then null else to_jsonb(new)->>who end;
  oldv := case when tg_op = 'INSERT' then null else to_jsonb(old)->>who end;
  if newv in ('transcript', 'ai') or oldv in ('transcript', 'ai') then
    raise exception 'only the server writes % = %', who, coalesce(newv, oldv) using errcode = '42501';
  end if;
  if tg_table_name = 'scores' and (newv = 'leader' or oldv = 'leader') and not private.is_leader() then
    raise exception 'only a leader writes a leader score' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists guard_writer on public.scores;
create trigger guard_writer before insert or update or delete on public.scores for each row execute function private.guard_score_writer();
drop trigger if exists guard_writer on public.priorities;
create trigger guard_writer before insert or update or delete on public.priorities for each row execute function private.guard_score_writer();

-- best score for a visit: leader, then full recording, then AI, then the phone; the main scorecard of the track
create or replace function public.best_score(p_interaction uuid) returns table (total real, max real, tier text, scorecard text, scored_by text)
language sql stable security invoker set search_path = public as $$
  select s.total, s.max, s.tier, s.scorecard, s.scored_by from scores s
   where s.interaction_id = p_interaction and s.scorecard in ('leader', 'tech_visit', 'sales_100', 'compliance', 'process_adherence')
   order by case s.scored_by when 'leader' then 0 when 'transcript' then 1 when 'ai' then 2 else 3 end,
            case s.scorecard when 'tech_visit' then 0 when 'sales_100' then 0 when 'compliance' then 1 else 2 end, s.created_at desc
   limit 1
$$;
grant execute on function public.best_score(uuid) to authenticated;

create or replace view public.interaction_list with (security_invoker = true) as
select i.id, i.tenant_id, i.team_id, i.member_id, m.full_name as employee, i.track, i.kind, i.status, i.started_at, i.ended_at,
       i.outcome, i.sold_amount, i.external_job_id, i.location_state,
       coalesce(c.name, i.field_data->'job'->>'label') as customer,
       (select r.status from recordings r where r.interaction_id = i.id order by r.started_at desc limit 1) as recording_status,
       (select r.duration_ms from recordings r where r.interaction_id = i.id order by r.started_at desc limit 1) as recording_ms,
       (select ce.decision from consent_events ce where ce.interaction_id = i.id order by ce.at desc limit 1) as consent,
       (select b.total from public.best_score(i.id) b) as score,
       (select b.scored_by from public.best_score(i.id) b) as score_by
from interactions i
join members m on m.id = i.member_id
left join customers c on c.id = i.customer_id;

-- what the rescore function reads for one visit (service role only)
create or replace function public.rescore_input(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'interaction', jsonb_build_object('id', i.id, 'tenant_id', i.tenant_id, 'track', i.track, 'status', i.status, 'started_at', i.started_at,
                                      'outcome', i.outcome, 'member_id', i.member_id, 'team_id', i.team_id),
    'field_data', i.field_data,
    'process', coalesce(
       (select pv.definition from process_versions pv where pv.id = i.process_version_id),
       (select pv.definition from process_versions pv where pv.tenant_id = i.tenant_id and pv.track = i.track and pv.is_active
          order by (pv.team_id is not distinct from i.team_id) desc, pv.published_at desc limit 1)),
    'recordings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'started_at', r.started_at, 'status', r.status) order by r.started_at)
                     from recordings r where r.interaction_id = i.id), '[]'),
    'segments', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'recording_id', s.recording_id, 'source', s.source, 'start_ms', s.start_ms,
                        'end_ms', s.end_ms, 'speaker', s.speaker, 'speaker_label', s.speaker_label, 'text', s.text, 'tone', s.tone,
                        'relevance', s.relevance, 'level_db', s.level_db) order by s.start_ms)
                     from transcript_segments s where s.interaction_id = i.id), '[]'),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('step_id', x.step_id, 'event', x.event, 'at', x.at) order by x.at)
                     from step_events x where x.interaction_id = i.id and x.event = 'entered'), '[]'),
    'checklist', coalesce((select jsonb_agg(jsonb_build_object('item_id', x.item_id, 'value', x.value, 'passed', x.passed))
                     from checklist_results x where x.interaction_id = i.id), '[]'),
    'options', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'price', x.price, 'items', x.items, 'chosen', x.chosen) order by x.position)
                     from options x where x.interaction_id = i.id), '[]'),
    'discount', (select max((x.payload->>'pct')::real) from coach_events x where x.interaction_id = i.id and x.kind = 'discount_approval')
  ) from interactions i where i.id = p_id
$$;
revoke all on function public.rescore_input(uuid) from public, anon, authenticated;
grant execute on function public.rescore_input(uuid) to service_role;

-- the visit page plays a moment in the right recording: transcript lines now say which recording they came from
create or replace function public.interaction_bundle(p_id uuid, p_transcript_source text default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'schema', 'podcoach.interaction.v1',
    'interaction', to_jsonb(i) - 'field_data',
    'field_data', i.field_data,
    'employee', (select jsonb_build_object('id', m.id, 'name', m.full_name, 'role', m.role, 'team_id', m.team_id) from members m where m.id = i.member_id),
    'customer', (select to_jsonb(c) from customers c where c.id = i.customer_id),
    'process',  (select jsonb_build_object('id', pv.id, 'version', pv.version, 'track', pv.track, 'definition', pv.definition) from process_versions pv where pv.id = i.process_version_id),
    'consent',  coalesce((select jsonb_agg(to_jsonb(x) order by x.at) from consent_events x where x.interaction_id = i.id), '[]'),
    'recordings', coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at) from recordings x where x.interaction_id = i.id), '[]'),
    'transcript', coalesce((select jsonb_agg(jsonb_build_object('start_ms', s.start_ms, 'end_ms', s.end_ms, 'speaker', s.speaker,
                        'text', s.text, 'confidence', s.confidence, 'tone', s.tone, 'source', s.source,
                        'id', s.id, 'recording_id', s.recording_id, 'relevance', s.relevance, 'relevance_by', s.relevance_by, 'level_db', s.level_db) order by s.start_ms)
                     from transcript_segments s where s.interaction_id = i.id
                      and s.source = coalesce(p_transcript_source,
                          (select s2.source from transcript_segments s2 where s2.interaction_id = i.id
                            order by case s2.source when 'server_final' then 0 when 'manual' then 1 when 'server_live' then 2 else 3 end limit 1))), '[]'),
    'steps',      coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.at) from step_events x where x.interaction_id = i.id), '[]'),
    'checklist',  coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.step_id, x.item_id) from checklist_results x where x.interaction_id = i.id), '[]'),
    'coach',      coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.at) from coach_events x where x.interaction_id = i.id), '[]'),
    'priorities', coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.rank) from priorities x where x.interaction_id = i.id), '[]'),
    'options',    coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.position) from options x where x.interaction_id = i.id), '[]'),
    'scores',     coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id') from scores x where x.interaction_id = i.id), '[]'),
    'insights',   coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id') from insights x where x.interaction_id = i.id), '[]'),
    'notes',      coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' order by x.created_at) from notes x where x.interaction_id = i.id), '[]')
  )
  from interactions i where i.id = p_id
$$;
