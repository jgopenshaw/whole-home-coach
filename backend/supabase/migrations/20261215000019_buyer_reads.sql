-- Whole-Home Coach: know your buyer (buyer-type discovery).
-- One row per visit: the buyer type Coach suggested, the type the employee confirmed, the backup, the two reads
-- (pace and focus), how the customer asked to be presented to, and the order the five discovery questions were asked
-- in. Labels, question ids and counts only: there is no column for anything anyone said, and every text column
-- only takes its fixed list of values. The table is not part of the learning store (learning.*): nothing here is
-- exported for AI training.
-- buyer_learning() turns a company's rows into counts the apps learn from: which question settles the read most
-- often, how often Coach's suggestion is kept, and how each way of presenting closes for each buyer type.

create table if not exists public.buyer_reads (
  interaction_id  uuid primary key references public.interactions(id) on delete cascade,
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  suggested_style text check (suggested_style in ('driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged')),
  confirmed_style text check (confirmed_style in ('driver', 'socializer', 'relater', 'analytical', 'ready', 'disengaged')),
  backup_style    text check (backup_style in ('driver', 'socializer', 'relater', 'analytical')),
  confidence      smallint check (confidence between 0 and 100),
  pace            text check (pace in ('fast', 'measured', 'not')),
  focus           text check (focus in ('results', 'people', 'mixed', 'not')),
  delivery_first  text check (delivery_first in ('rec', 'how')),            -- recommendation first, or how we got there first
  detail          text check (detail in ('short', 'full')),
  question_order  text[] not null default '{}'
                  check (question_order <@ array['q1', 'q2', 'q3', 'q4', 'q5']::text[] and cardinality(question_order) <= 5),
  decisive_q      text check (decisive_q in ('q1', 'q2', 'q3', 'q4', 'q5')),  -- the question asked last when the read became clear
  signals         smallint check (signals between 0 and 500),
  people          smallint check (people between 0 and 6),                   -- people in the room Coach read separately
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists buyer_reads_tenant on public.buyer_reads (tenant_id);
alter table public.buyer_reads enable row level security;

-- the company comes from the visit, never from the browser
drop trigger if exists fill_tenant on public.buyer_reads;
create trigger fill_tenant before insert on public.buyer_reads for each row execute function private.fill_tenant();
create or replace function private.buyer_reads_keep() returns trigger
language plpgsql as $$
begin
  new.interaction_id := old.interaction_id; new.tenant_id := old.tenant_id; new.created_at := old.created_at; new.updated_at := now();
  return new;
end $$;
drop trigger if exists keep on public.buyer_reads;
create trigger keep before update on public.buyer_reads for each row execute function private.buyer_reads_keep();

-- read: whoever can see the visit (the employee, their pod leader, managers and admins of the company).
-- write: the employee who ran the visit. No delete policy: the row goes with the visit.
drop policy if exists read on public.buyer_reads;
drop policy if exists own_insert on public.buyer_reads;
drop policy if exists own_update on public.buyer_reads;
create policy read on public.buyer_reads for select to authenticated using (private.can_see_interaction(interaction_id));
create policy own_insert on public.buyer_reads for insert to authenticated with check (private.owns_interaction(interaction_id));
create policy own_update on public.buyer_reads for update to authenticated using (private.owns_interaction(interaction_id));
grant select, insert, update on public.buyer_reads to authenticated;

-- What the apps learn from, for the signed-in person's own company: counts only, no visit, person or customer.
-- questions: how often each was asked, and how often it was the one that settled the read.
-- styles:    visits, sales and how often the employee kept Coach's suggestion, per confirmed type.
-- delivery:  visits and sales per confirmed type and way of presenting (rec = recommendation first, how = how we got there).
create or replace function public.buyer_learning(p_days integer default 365) returns jsonb
language sql stable security definer set search_path = public as $$
  with b as (
    select br.*, coalesce(i.outcome ~* 'sold' and i.outcome !~* 'not sold', false) sold
      from buyer_reads br join interactions i on i.id = br.interaction_id
     where br.tenant_id = private.my_tenant() and private.my_tenant() is not null
       and i.status = 'completed'
       and i.started_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 365), 730)))
  )
  select jsonb_build_object(
    'days', greatest(1, least(coalesce(p_days, 365), 730)),
    'visits', (select count(*) from b where confirmed_style is not null),
    'questions', coalesce((select jsonb_object_agg(q, jsonb_build_object('asked', asked, 'decisive', decisive)) from (
        select q, count(*) filter (where q = any(b.question_order)) asked, count(*) filter (where b.decisive_q = q) decisive
          from unnest(array['q1', 'q2', 'q3', 'q4', 'q5']) q left join b on true group by q) x), '{}'::jsonb),
    'styles', coalesce((select jsonb_object_agg(confirmed_style, jsonb_build_object('n', n, 'sold', sold, 'kept', kept)) from (
        select confirmed_style, count(*) n, count(*) filter (where sold) sold, count(*) filter (where suggested_style = confirmed_style) kept
          from b where confirmed_style is not null group by confirmed_style) x), '{}'::jsonb),
    'delivery', coalesce((select jsonb_object_agg(confirmed_style, d) from (
        select confirmed_style, jsonb_object_agg(delivery_first, jsonb_build_object('n', n, 'sold', sold)) d from (
          select confirmed_style, delivery_first, count(*) n, count(*) filter (where sold) sold
            from b where confirmed_style is not null and delivery_first is not null group by confirmed_style, delivery_first) y
        group by confirmed_style) x), '{}'::jsonb))
$$;
revoke all on function public.buyer_learning(integer) from public;
grant execute on function public.buyer_learning(integer) to authenticated;
