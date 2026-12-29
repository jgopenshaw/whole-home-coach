-- Whole-Home Coach: trades for each person (0.49.0). Safe to run twice.
-- A technician has one trade. A salesperson has a list of trades they are approved to sell; an empty list means nobody has
-- picked them yet, and nothing is held back. Only managers and admins change these, never their own, through
-- set_member_trades. Phones and the console read them with the rest of the member row (js/trades.js).

alter table public.members add column if not exists trade text;
alter table public.members add column if not exists sell_trades text[] not null default '{}';
comment on column public.members.trade is 'Technicians only: hvac, plumbing or electrical. Set with set_member_trades.';
comment on column public.members.sell_trades is 'Salespeople only: the trades they are approved to sell. Empty = not picked yet. Set with set_member_trades.';
alter table public.members drop constraint if exists members_trade_check;
alter table public.members add constraint members_trade_check check (trade in ('hvac', 'plumbing', 'electrical'));
alter table public.members drop constraint if exists members_sell_trades_check;
alter table public.members add constraint members_sell_trades_check
  check (sell_trades <@ array['hvac', 'plumbing', 'water', 'electrical', 'insulation'] and array_position(sell_trades, null) is null);

-- Runs as the caller (not security definer), so is_server() is true only for the server and for set_member_trades.
-- A new technician starts as heating and cooling, a new salesperson with nothing picked, and a changed role starts over.
create or replace function private.guard_member_trades() returns trigger
language plpgsql security invoker set search_path = public as $$
declare
  server boolean := private.is_server();
  start_trade text;
  was_set boolean := false;
begin
  if tg_op <> 'INSERT' then
    was_set := coalesce(old.trade, 'hvac') <> 'hvac' or cardinality(old.sell_trades) > 0;
  end if;
  -- a pod leader cannot get around the trades by changing the person's role, or removing them and adding them again
  if tg_op <> 'INSERT' and was_set and not server and coalesce(private.my_role(), '') not in ('manager', 'admin')
     and (tg_op = 'DELETE' or new.role is distinct from old.role) then
    raise exception 'a manager or admin has to change this person, because their trades are set' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;

  start_trade := case when new.role = 'tech' then 'hvac' end;
  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    new.trade := start_trade;
    new.sell_trades := '{}';
  elsif not server and (
      (tg_op = 'INSERT' and (coalesce(new.trade, 'hvac') <> 'hvac' or cardinality(new.sell_trades) > 0))
      or (tg_op = 'UPDATE' and (new.trade is distinct from old.trade or new.sell_trades is distinct from old.sell_trades))) then
    raise exception 'use set_member_trades to change trades' using errcode = '42501';
  end if;
  -- each role keeps only what applies to it
  new.trade := case when new.role = 'tech' then coalesce(new.trade, start_trade) end;
  if new.role <> 'sales' then new.sell_trades := '{}'; end if;
  return new;
end $$;
drop trigger if exists guard_member_trades on public.members;
create trigger guard_member_trades before insert or update or delete on public.members
  for each row execute function private.guard_member_trades();

-- people already on the technician track start as heating and cooling
update public.members set trade = 'hvac' where role = 'tech' and trade is null;

-- One person's trades. A technician: p_trade. A salesperson: p_sell, at least one.
create or replace function public.set_member_trades(p_member uuid, p_trade text default null, p_sell text[] default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  every constant text[] := array['hvac', 'plumbing', 'water', 'electrical', 'insulation'];
  m members;
  sell text[];
begin
  if not coalesce(private.my_role() in ('manager', 'admin'), false) then raise exception 'managers and admins only' using errcode = '42501'; end if;
  select * into m from members where id = p_member and tenant_id = private.my_tenant() for update;
  if m.id is null then raise exception 'this person is not in your company' using errcode = '42501'; end if;
  if m.id = private.my_member() then raise exception 'nobody can change their own trades' using errcode = '42501'; end if;

  if m.role = 'tech' then
    if p_sell is not null or not coalesce(p_trade in ('hvac', 'plumbing', 'electrical'), false) then
      raise exception 'a technician has one trade: heating and cooling, plumbing or electrical' using errcode = '22023';
    end if;
    update members set trade = p_trade where id = m.id;
  elsif m.role = 'sales' then
    if p_trade is not null or coalesce(cardinality(p_sell), 0) = 0 or not p_sell <@ every or array_position(p_sell, null) is not null then
      raise exception 'pick at least one trade this salesperson can sell' using errcode = '22023';
    end if;
    select array_agg(t order by n) into sell from unnest(every) with ordinality x(t, n) where t = any (p_sell);
    update members set sell_trades = sell where id = m.id;
  else
    raise exception 'only technicians and salespeople have trades' using errcode = '22023';
  end if;
  insert into events (tenant_id, type, entity, entity_id, payload)
    values (m.tenant_id, 'team.trades_set', 'members', m.id::text, jsonb_build_object('by', private.my_member(),
      'from', jsonb_build_object('trade', m.trade, 'sell', m.sell_trades), 'to', jsonb_build_object('trade', p_trade, 'sell', sell)));
  return jsonb_build_object('trade', p_trade, 'sell_trades', to_jsonb(coalesce(sell, '{}')));
end $$;
revoke all on function public.set_member_trades(uuid, text, text[]) from public, anon;
grant execute on function public.set_member_trades(uuid, text, text[]) to authenticated;
