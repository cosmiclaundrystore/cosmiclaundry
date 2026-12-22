-- A "Fast Selling" tag on tees (shown on the shop cards and the tee page), ticked per tee in the admin.
alter table public.products add column if not exists is_fast_selling boolean not null default false;

create or replace function public.admin_save_product(p jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_id text := p->>'id';
  v_region record;
  v_color record;
  v_size record;
begin
  if coalesce((p->>'is_new')::boolean, false) then
    if exists (select 1 from public.products where id = v_id) then
      raise exception 'product_exists';
    end if;
    insert into public.products (id, collection_id, name, description, default_color, sort_order, is_active, is_seasonal, is_fast_selling, image_base)
    values (v_id, p->>'collection_id', p->>'name', coalesce(p->>'description', ''), p->>'default_color',
            coalesce((p->>'sort_order')::integer, 0), coalesce((p->>'is_active')::boolean, true),
            coalesce((p->>'is_seasonal')::boolean, false),
            coalesce((p->>'is_fast_selling')::boolean, false), p->>'image_base');
    insert into public.product_colors (product_id, color, label, sort_order)
    values (v_id, 'black', 'Black', 0), (v_id, 'white', 'White', 1);
    insert into public.product_variants (product_id, color, size)
    select v_id, c, s from unnest(array['black', 'white']) c cross join unnest(array['S', 'M', 'L', 'XL']) s;
  else
    update public.products set
      collection_id = p->>'collection_id',
      name = p->>'name',
      description = coalesce(p->>'description', ''),
      default_color = p->>'default_color',
      sort_order = coalesce((p->>'sort_order')::integer, sort_order),
      is_active = coalesce((p->>'is_active')::boolean, is_active),
      is_seasonal = coalesce((p->>'is_seasonal')::boolean, is_seasonal),
      is_fast_selling = coalesce((p->>'is_fast_selling')::boolean, is_fast_selling),
      image_base = case when p ? 'image_base' then p->>'image_base' else image_base end
    where id = v_id;
    if not found then
      raise exception 'product_not_found';
    end if;
  end if;

  for v_region in select key, value from jsonb_each(coalesce(p->'prices', '{}'::jsonb)) loop
    if jsonb_typeof(v_region.value) = 'null' then
      delete from public.product_prices where product_id = v_id and region_code = v_region.key;
    else
      insert into public.product_prices (product_id, region_code, amount_minor)
      values (v_id, v_region.key, (v_region.value #>> '{}')::integer)
      on conflict (product_id, region_code) do update set amount_minor = excluded.amount_minor;
    end if;
  end loop;

  for v_color in select key, value from jsonb_each(coalesce(p->'stock', '{}'::jsonb)) loop
    for v_size in select key, value from jsonb_each(v_color.value) loop
      update public.product_variants set
        stock = case when jsonb_typeof(v_size.value) = 'null' then null else (v_size.value #>> '{}')::integer end
      where product_id = v_id and color = v_color.key and size = v_size.key;
    end loop;
  end loop;
end;
$function$;
