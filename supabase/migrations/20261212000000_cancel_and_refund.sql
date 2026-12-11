-- Customers can cancel a paid order until it is dispatched, and the admin refunds it through OnePay's refund API.
-- A cancelled order keeps its 'cancelled' status. The refund is recorded beside it:
--   refund_id    OnePay's refund id (null when the refund was made some other way, e.g. a bank transfer)
--   refunded_at  when the refund was started
alter table public.orders
  add column if not exists refund_id text,
  add column if not exists refunded_at timestamptz;

-- Stock goes back up when a paid order is cancelled (it went down when the order was paid).
create or replace function public.restore_stock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.product_variants v
  set stock = v.stock + i.quantity
  from (
    select product_id, color, size, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = new.id and product_id is not null
    group by product_id, color, size
  ) i
  where v.product_id = i.product_id and v.color = i.color and v.size = i.size and v.stock is not null;
  return new;
end;
$$;
revoke execute on function public.restore_stock_on_cancel() from public, anon, authenticated;

create trigger orders_restore_stock_on_cancel
  after update of status on public.orders
  for each row
  when (new.status = 'cancelled' and old.status in ('paid', 'fulfilled'))
  execute function public.restore_stock_on_cancel();
