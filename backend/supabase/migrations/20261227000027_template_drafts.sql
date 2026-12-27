-- Whole-Home Coach: builder drafts shared through the database (Expert in the Room, PR 6).
-- The Process Builder saves each template a moment after an edit, so every admin (and every computer) sees the same
-- draft. Publishing is unchanged: the phones only get a template when someone publishes it.
--   rev         goes up by one each time the draft, name or archived flag changes (also through publish_process)
--   updated_by  who changed it last
-- A save names the rev it started from; if someone saved in between, the save is refused and the console asks which
-- version to keep. Company wording, not customer data: readable by the company (as before), written by leaders.
alter table public.process_templates add column if not exists rev integer not null default 0;
alter table public.process_templates add column if not exists updated_by uuid references public.members(id) on delete set null;

-- rev and updated_by are set here, never by the caller
create or replace function private.template_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.rev := 1;
  elsif new.draft is distinct from old.draft or new.name is distinct from old.name or new.archived is distinct from old.archived then
    new.rev := old.rev + 1;
  else
    new.rev := old.rev;
  end if;
  if auth.uid() is not null then
    new.updated_by := private.my_member();
  elsif tg_op = 'UPDATE' then
    new.updated_by := coalesce(new.updated_by, old.updated_by);
  end if;
  return new;
end $$;
drop trigger if exists stamp on public.process_templates;
create trigger stamp before insert or update on public.process_templates for each row execute function private.template_stamp();

-- Save one template's draft. p_base_rev: the rev this computer last saw (null for a template it never saved).
-- Returns {status:'saved', rev, updated_at} or {status:'conflict', rev, name, draft, archived, updated_at, by}.
create or replace function public.save_template_draft(p_client_ref text, p_track text, p_name text, p_draft jsonb,
                                                      p_base_rev integer, p_force boolean default false)
returns jsonb language plpgsql security invoker set search_path = public, private as $$
declare t public.process_templates;
begin
  if not coalesce(private.is_leader(), false) then
    raise exception 'only leaders, managers and admins edit templates' using errcode = '42501';
  end if;
  if coalesce(char_length(p_client_ref), 0) not between 1 and 80 then raise exception 'bad template id' using errcode = '22023'; end if;
  if p_track not in ('tech', 'sales', 'csr', 'outbound') then raise exception 'bad track' using errcode = '22023'; end if;
  if coalesce(char_length(trim(p_name)), 0) not between 1 and 200 then raise exception 'bad template name' using errcode = '22023'; end if;
  if jsonb_typeof(p_draft) is distinct from 'object' then raise exception 'a draft is an object' using errcode = '22023'; end if;
  if octet_length(p_draft::text) > 1500000 then raise exception 'this template is too large to save' using errcode = '22023'; end if;

  select * into t from public.process_templates
   where tenant_id = private.my_tenant() and client_ref = p_client_ref for update;
  if not found then
    insert into public.process_templates (tenant_id, track, name, client_ref, draft, created_by)
    values (private.my_tenant(), p_track, trim(p_name), p_client_ref, p_draft, private.my_member())
    returning * into t;
    return jsonb_build_object('status', 'saved', 'rev', t.rev, 'updated_at', t.updated_at);
  end if;
  if not p_force and t.rev is distinct from p_base_rev then
    return jsonb_build_object('status', 'conflict', 'rev', t.rev, 'name', t.name, 'draft', t.draft,
      'archived', t.archived, 'updated_at', t.updated_at,
      'by', (select m.full_name from public.members m where m.id = t.updated_by));
  end if;
  update public.process_templates
     set draft = p_draft, name = trim(p_name), track = p_track, archived = false
   where id = t.id
   returning * into t;
  return jsonb_build_object('status', 'saved', 'rev', t.rev, 'updated_at', t.updated_at);
end $$;

-- Delete a template from the builder: hidden for everyone in the company; the row (and its published versions) stay.
create or replace function public.archive_template(p_client_ref text) returns jsonb
language plpgsql security invoker set search_path = public, private as $$
declare t public.process_templates;
begin
  if not coalesce(private.is_leader(), false) then
    raise exception 'only leaders, managers and admins edit templates' using errcode = '42501';
  end if;
  update public.process_templates set archived = true
   where tenant_id = private.my_tenant() and client_ref = p_client_ref
   returning * into t;
  if not found then return jsonb_build_object('status', 'missing'); end if;
  perform private.emit(t.tenant_id, 'process.template_deleted', 'process_templates', t.id::text, null,
    jsonb_build_object('name', t.name, 'track', t.track));
  return jsonb_build_object('status', 'archived', 'rev', t.rev);
end $$;

-- The company's templates for the builder: drafts with who changed them last. Leaders, managers and admins only.
create or replace function public.list_template_drafts()
returns table (client_ref text, name text, track text, draft jsonb, rev integer, archived boolean,
               updated_at timestamptz, by_name text)
language sql stable security invoker set search_path = public, private as $$
  select t.client_ref, t.name, t.track, t.draft, t.rev, t.archived, t.updated_at, m.full_name
    from public.process_templates t
    left join public.members m on m.id = t.updated_by
   where t.tenant_id = private.my_tenant() and coalesce(private.is_leader(), false)
     and t.client_ref is not null and t.draft is not null
   order by t.updated_at desc
$$;

revoke all on function public.save_template_draft(text, text, text, jsonb, integer, boolean) from public, anon;
revoke all on function public.archive_template(text) from public, anon;
revoke all on function public.list_template_drafts() from public, anon;
grant execute on function public.save_template_draft(text, text, text, jsonb, integer, boolean) to authenticated;
grant execute on function public.archive_template(text) to authenticated;
grant execute on function public.list_template_drafts() to authenticated;
