-- Cash on delivery (COD).
--   orders.payment_method   how the customer chose to pay: 'onepay' (online) or 'cod'. Every earlier order is 'onepay'.
--   status 'confirmed'      a cash order that has been placed and can be packed; the cash is still to be collected.
-- When the admin records the cash it becomes 'paid' with a paid_at, so sales are counted when the money arrives.
-- A refused or cancelled cash order goes from 'confirmed' to 'cancelled' and never has a paid_at.
--
-- The site works before and after this migration: it only offers cash on delivery once payment_method exists. Nothing
-- here changes for online orders, so it can be applied before the new version of the site goes live.

alter table public.orders
  add column payment_method text not null default 'onepay' check (payment_method in ('onepay', 'cod'));

alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('pending', 'confirmed', 'paid', 'failed', 'cancelled', 'fulfilled', 'refunded')
    and (status <> 'confirmed' or payment_method = 'cod'));

-- ---------- Stock: a cash order takes its plain tees when it is placed, not again when the cash is recorded ----------
drop trigger orders_blank_stock_on_paid on public.orders;
create trigger orders_blank_stock_on_paid
  after update of status on public.orders
  for each row
  when (new.status in ('paid', 'confirmed') and old.status not in ('paid', 'fulfilled', 'confirmed'))
  execute function public.blank_stock_on_paid();

-- A cash order gives them back only if it is cancelled before packing starts: after that the plain tees are printed.
drop trigger orders_blank_stock_on_cancel on public.orders;
create trigger orders_blank_stock_on_cancel
  after update of status on public.orders
  for each row
  when (new.status in ('cancelled', 'refunded')
    and (old.status in ('paid', 'fulfilled') or (old.status = 'confirmed' and old.fulfillment_status = 'unfulfilled')))
  execute function public.blank_stock_on_cancel();

-- ---------- Credits and rewards ----------
create or replace function public.orders_credit_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_earned integer;
begin
  -- Paid (or placed with cash on delivery) with a reward: the reward is used up.
  if new.reward_id is not null and new.status in ('paid', 'fulfilled', 'confirmed') and old.status is distinct from new.status then
    update public.rewards set status = 'used', used_at = now(), order_id = new.id
    where id = new.reward_id and status <> 'used';
  end if;
  -- Cancelled or refunded: the reward comes back.
  if new.reward_id is not null and new.status in ('cancelled', 'refunded') and old.status is distinct from new.status then
    update public.rewards set status = 'available', used_at = null, order_id = null where id = new.reward_id;
  end if;
  -- Refunded after its credits were given: they are taken back.
  if new.status = 'refunded' and old.status is distinct from 'refunded' and new.user_id is not null then
    select delta into v_earned from public.credit_ledger where order_id = new.id and reason = 'order_delivered';
    if v_earned is not null then
      insert into public.credit_ledger (user_id, order_id, delta, reason, note)
      values (new.user_id, new.id, -v_earned, 'order_refunded', new.number)
      on conflict do nothing;
    end if;
  end if;
  -- Delivered: credits are earned. For cash on delivery that is once the cash is recorded (grant_order_credits only
  -- pays out on paid orders), so it is tried again when a delivered cash order becomes paid.
  if new.fulfillment_status = 'delivered'
     and (old.fulfillment_status is distinct from 'delivered' or (old.status = 'confirmed' and new.status = 'paid')) then
    perform public.grant_order_credits(new.id);
  end if;
  return new;
end;
$$;

-- ---------- Placing an order: same as before, plus the payment method ----------
create or replace function public.create_order(p jsonb)
 returns table(order_id uuid, order_number text)
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_order public.orders;
  v_user uuid := nullif(p->>'user_id', '')::uuid;
  v_reward uuid := nullif(p->>'reward_id', '')::uuid;
  v_method text := coalesce(nullif(p->>'payment_method', ''), 'onepay');
begin
  -- Nothing is paid up front, so one person can only have 3 cash orders waiting to be dispatched. The lock stops
  -- several sent at the same moment from all getting through.
  if v_method = 'cod' then
    perform pg_advisory_xact_lock(hashtext('cod-orders'));
    if (select count(*) from public.orders
        where payment_method = 'cod' and status = 'confirmed' and fulfillment_status in ('unfulfilled', 'packed')
          and (phone = p->>'phone' or lower(email) = lower(p->>'email'))) >= 3 then
      raise exception 'cod_limit';
    end if;
  end if;

  -- A reward can only be used by its owner, once, and not by two orders at the same time.
  if v_reward is not null then
    update public.rewards set status = 'held'
    where id = v_reward and user_id = v_user and status = 'available';
    if not found then
      raise exception 'reward_unavailable';
    end if;
  end if;

  insert into public.orders (
    region_code, currency, subtotal_minor, shipping_minor, discount_minor, total_minor,
    email, phone, first_name, last_name, address_line1, address_line2, city, postcode, country_code, notes,
    access_token_hash, visitor_country, user_id, reward_id, terms_accepted_at, terms_version, payment_method
  ) values (
    p->>'region_code', p->>'currency', (p->>'subtotal_minor')::integer, (p->>'shipping_minor')::integer,
    coalesce((p->>'discount_minor')::integer, 0), (p->>'total_minor')::integer,
    p->>'email', p->>'phone', p->>'first_name', p->>'last_name', p->>'address_line1', nullif(p->>'address_line2', ''),
    p->>'city', p->>'postcode', p->>'country_code', nullif(p->>'notes', ''),
    p->>'access_token_hash', upper(nullif(p->>'visitor_country', '')), v_user, v_reward,
    case when nullif(p->>'terms_version', '') is not null then now() end, nullif(p->>'terms_version', ''), v_method
  )
  returning * into v_order;

  if v_reward is not null then
    update public.rewards set order_id = v_order.id where id = v_reward;
  end if;

  insert into public.order_items (order_id, product_id, product_name, color, size, quantity, unit_price_minor, line_total_minor, design_path, design_note)
  select v_order.id, i->>'product_id', i->>'product_name', i->>'color', i->>'size', (i->>'quantity')::integer,
         (i->>'unit_price_minor')::integer, (i->>'line_total_minor')::integer,
         nullif(i->>'design_path', ''), nullif(i->>'design_note', '')
  from jsonb_array_elements(p->'items') as i;

  if not found then
    raise exception 'An order needs at least one item';
  end if;

  -- Cash on delivery has no payment to wait for: the order is on straight away. This is a separate update, after the
  -- lines are in, so the stock and reward triggers run just as they do when a card payment comes through.
  if v_method = 'cod' then
    update public.orders set status = 'confirmed' where id = v_order.id;
  end if;

  return query select v_order.id, v_order.number;
end;
$function$;
