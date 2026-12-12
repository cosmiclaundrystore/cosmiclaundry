-- Proof that the shopper agreed to the Terms & Conditions before paying: when they ticked the box at checkout,
-- and which version of the Terms (its effective date) was live at the time.
-- Older orders, placed before the tick existed, keep null.

alter table public.orders
  add column terms_accepted_at timestamptz,
  add column terms_version text check (terms_version is null or char_length(terms_version) <= 40);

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
begin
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
    access_token_hash, visitor_country, user_id, reward_id, terms_accepted_at, terms_version
  ) values (
    p->>'region_code', p->>'currency', (p->>'subtotal_minor')::integer, (p->>'shipping_minor')::integer,
    coalesce((p->>'discount_minor')::integer, 0), (p->>'total_minor')::integer,
    p->>'email', p->>'phone', p->>'first_name', p->>'last_name', p->>'address_line1', nullif(p->>'address_line2', ''),
    p->>'city', p->>'postcode', p->>'country_code', nullif(p->>'notes', ''),
    p->>'access_token_hash', upper(nullif(p->>'visitor_country', '')), v_user, v_reward,
    case when nullif(p->>'terms_version', '') is not null then now() end, nullif(p->>'terms_version', '')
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

  return query select v_order.id, v_order.number;
end;
$function$;
