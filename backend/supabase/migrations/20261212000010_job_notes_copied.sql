-- Whole-Home Coach: job notes are copied, not synced (upgrade 13, 2026-12-12)
-- Signed-in visits never claim a sync to a field service system when nothing was sent. The wrap-up shows the
-- job notes and "Finish visit and copy notes": the tech pastes them into the job. That is recorded as 'copied'.
alter table public.integration_syncs drop constraint if exists integration_syncs_status_check;
alter table public.integration_syncs add constraint integration_syncs_status_check
  check (status in ('queued','sent','ok','failed','simulated','copied'));
