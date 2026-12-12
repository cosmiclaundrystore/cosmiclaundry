-- Move BOBLIFTSCRAZY, Livin' Like Larry and Everyday's Arm Day into the Gym Laundry, then remove the
-- SpongeBob, Rick and Morty and Popeye Laundries and their other tees. Colours, variants and prices go with
-- the deleted products (on delete cascade); order lines keep their details with product_id set to null.
update public.products set collection_id = 'gym', sort_order = 1340 where id = 'spongebob';
update public.products set collection_id = 'gym', sort_order = 1350 where id = 'livin-like-larry';
update public.products set collection_id = 'gym', sort_order = 1360 where id = 'popeye';
delete from public.products where id in ('i-went-to-college', 'i-like-money', 'goofy-goober', 'rick-and-morty');
delete from public.collections where id in ('spongebob', 'rick-and-morty', 'popeye');
update public.collections
set description = 'Geese on the bench, a gingerbread man on the bar and Santa in the squat rack. Eighteen gym tees in black and white.'
where id = 'gym';
