-- Remove the Mona Splita tee and the Bad Influence Laundry (with its only tee, A BUM).
-- Colours, variants and prices go with the products (on delete cascade); order lines keep their name,
-- colour, size and price, and their product_id becomes null (on delete set null).
delete from public.products where id in ('mona-splita', 'a-bum');
delete from public.collections where id = 'bad-influence';
update public.collections
set description = 'Tren Lisa and Mona Lifta. Two familiar faces with a little extra attitude.'
where id = 'mona-lisa';
