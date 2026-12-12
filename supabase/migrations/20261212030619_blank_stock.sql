-- Plain-tee (blank) stock. The store keeps plain black and white tees and prints each design on demand, so stock is
-- counted per colour and size, shared by every design (a Black M blank can become any tee in Black M).
-- This replaces the per-design stock in product_variants.stock, which is no longer read or changed.
--
--   blank_stock            one row per colour and size: how many can still be sold, the low-stock alert level and the cost
--   blank_stock_movements  every change: restocks, sales, cancellations, counts and adjustments (misprints, damage)
--
-- on_hand = null means the size isn't tracked yet: it sells without limit until the admin enters a count.
-- on_hand goes down when an order is paid and back up when a paid order is cancelled or refunded, so it is the number
-- still free to sell. Blanks for paid orders not yet printed are already taken off it.

create table public.blank_stock (
  color text not null check (color in ('black', 'white')),
  size text not null check (size in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
  on_hand integer check (on_hand is null or on_hand >= 0),
  low_level integer not null default 5 check (low_level between 0 and 9999),
  -- What one plain tee costs the store, in LKR minor units (LKR 850.00 = 85000). Null until the admin enters it.
  unit_cost_minor integer check (unit_cost_minor is null or unit_cost_minor between 0 and 100000000),
  updated_at timestamptz not null default now(),
  primary key (color, size)
);
create trigger blank_stock_set_updated_at before update on public.blank_stock
  for each row execute function public.set_updated_at();

insert into public.blank_stock (color, size)
select c, s from unnest(array['black', 'white']) c cross join unnest(array['S', 'M', 'L', 'XL', 'XXL']) s;

create table public.blank_stock_movements (
  id bigint generated always as identity primary key,
  color text not null,
  size text not null,
  change integer not null,
  reason text not null check (reason in ('restock', 'count', 'sale', 'cancel', 'misprint', 'damaged', 'correction', 'other')),
  on_hand_after integer,
  -- Cost of one blank when this happened: kept on sales so profit uses the price paid at the time.
  unit_cost_minor integer,
  order_id uuid references public.orders (id) on delete set null,
  note text check (char_length(note) <= 500),
  created_by text,
  created_at timestamptz not null default now(),
  foreign key (color, size) references public.blank_stock (color, size) on update cascade on delete cascade
);
create index blank_stock_movements_created_at_idx on public.blank_stock_movements (created_at desc);
create index blank_stock_movements_order_id_idx on public.blank_stock_movements (order_id);

-- The shop may read how many blanks are left (to refuse sizes that ran out), never what they cost.
alter table public.blank_stock enable row level security;
alter table public.blank_stock_movements enable row level security;
create policy "Anyone can read blank stock levels" on public.blank_stock for select to anon, authenticated using (true);
revoke all on public.blank_stock, public.blank_stock_movements from anon, authenticated;
grant select (color, size, on_hand) on public.blank_stock to anon, authenticated;

-- ---------- Paid orders take blanks; cancelled or refunded paid orders give them back ----------

create or replace function public.blank_stock_on_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_after integer;
  v_cost integer;
begin
  for r in
    select color, size, sum(quantity)::integer as quantity
    from public.order_items where order_id = new.id
    group by color, size
  loop
    update public.blank_stock b
    set on_hand = case when b.on_hand is null then null else greatest(b.on_hand - r.quantity, 0) end
    where b.color = r.color and b.size = r.size
    returning b.on_hand, b.unit_cost_minor into v_after, v_cost;
    if found then
      insert into public.blank_stock_movements (color, size, change, reason, on_hand_after, unit_cost_minor, order_id)
      values (r.color, r.size, -r.quantity, 'sale', v_after, v_cost, new.id);
    end if;
  end loop;
  return new;
end;
$$;

create or replace function public.blank_stock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_after integer;
begin
  for r in
    select color, size, sum(quantity)::integer as quantity
    from public.order_items where order_id = new.id
    group by color, size
  loop
    update public.blank_stock b
    set on_hand = case when b.on_hand is null then null else b.on_hand + r.quantity end
    where b.color = r.color and b.size = r.size
    returning b.on_hand into v_after;
    if found then
      insert into public.blank_stock_movements (color, size, change, reason, on_hand_after, order_id)
      values (r.color, r.size, r.quantity, 'cancel', v_after, new.id);
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function public.blank_stock_on_paid(), public.blank_stock_on_cancel() from public, anon, authenticated;

-- The per-design stock triggers are replaced by the blank stock ones.
drop trigger if exists orders_decrement_stock_on_paid on public.orders;
drop trigger if exists orders_restore_stock_on_cancel on public.orders;
drop function if exists public.decrement_stock_on_paid();
drop function if exists public.restore_stock_on_cancel();

create trigger orders_blank_stock_on_paid
  after update of status on public.orders
  for each row
  when (new.status = 'paid' and old.status not in ('paid', 'fulfilled'))
  execute function public.blank_stock_on_paid();

create trigger orders_blank_stock_on_cancel
  after update of status on public.orders
  for each row
  when (new.status in ('cancelled', 'refunded') and old.status in ('paid', 'fulfilled'))
  execute function public.blank_stock_on_cancel();

-- ---------- Admin changes (server only, secret key) ----------

-- Applies several stock changes in one transaction.
--   p = { by: "admin@…", note: "…", lines: [ { color, size, reason, add?: int, set?: int, unit_cost_minor?: int } ] }
--   add  adds to the count (negative takes away; a restock starts tracking a size that wasn't tracked)
--   set  replaces the count (a stock take)
--   unit_cost_minor (optional, restocks) also updates the cost of that colour and size
-- Fails without changing anything if a line would take a size below zero.
create or replace function public.admin_change_blank_stock(p jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  l jsonb;
  v_color text;
  v_size text;
  v_reason text;
  v_old integer;
  v_new integer;
  v_cost integer;
  v_count integer := 0;
begin
  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    v_color := l->>'color';
    v_size := l->>'size';
    v_reason := l->>'reason';
    if v_reason not in ('restock', 'count', 'misprint', 'damaged', 'correction', 'other') then
      raise exception 'Unknown reason %', v_reason using errcode = '22023';
    end if;
    v_cost := nullif(l->>'unit_cost_minor', '')::integer;

    select on_hand into v_old from public.blank_stock where color = v_color and size = v_size for update;
    if not found then
      raise exception 'Unknown blank % %', v_color, v_size using errcode = '22023';
    end if;

    if l ? 'set' then
      v_new := (l->>'set')::integer;
    else
      v_new := coalesce(v_old, 0) + (l->>'add')::integer;
    end if;
    if v_new < 0 then
      raise exception 'Only % % % left', coalesce(v_old, 0), v_color, v_size using errcode = '23514';
    end if;
    if v_new = coalesce(v_old, -1) and v_cost is null then
      continue;
    end if;

    update public.blank_stock
    set on_hand = v_new, unit_cost_minor = coalesce(v_cost, unit_cost_minor)
    where color = v_color and size = v_size;

    insert into public.blank_stock_movements (color, size, change, reason, on_hand_after, unit_cost_minor, note, created_by)
    values (v_color, v_size, v_new - coalesce(v_old, 0), v_reason, v_new, v_cost,
            nullif(left(coalesce(p->>'note', ''), 500), ''), left(p->>'by', 200));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Saves cost and low-stock alert level per colour and size.
--   p = { lines: [ { color, size, unit_cost_minor: int | null, low_level: int } ] }
create or replace function public.admin_save_blank_settings(p jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  l jsonb;
  v_count integer := 0;
begin
  for l in select * from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) loop
    update public.blank_stock
    set unit_cost_minor = nullif(l->>'unit_cost_minor', '')::integer,
        low_level = coalesce(nullif(l->>'low_level', '')::integer, low_level)
    where color = l->>'color' and size = l->>'size';
    if found then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end;
$$;

-- Stops tracking a size (it sells without limit again).
create or replace function public.admin_untrack_blank(p_color text, p_size text, p_by text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.blank_stock set on_hand = null where color = p_color and size = p_size and on_hand is not null;
  if found then
    insert into public.blank_stock_movements (color, size, change, reason, on_hand_after, note, created_by)
    values (p_color, p_size, 0, 'other', null, 'Stopped tracking', left(p_by, 200));
  end if;
end;
$$;

revoke execute on function public.admin_change_blank_stock(jsonb), public.admin_save_blank_settings(jsonb),
  public.admin_untrack_blank(text, text, text) from public, anon, authenticated;
grant execute on function public.admin_change_blank_stock(jsonb), public.admin_save_blank_settings(jsonb),
  public.admin_untrack_blank(text, text, text) to service_role;
grant select, insert, update on public.blank_stock, public.blank_stock_movements to service_role;
