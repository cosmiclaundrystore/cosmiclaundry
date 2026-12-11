-- Batch gym (Gym Laundry.zip): 1 new Laundry, 8 new tees. Manifest: batches/gym.json.
-- Photos: public/assets/products/<id>-{black,white}[-480].webp (image_base stays null, like the other batch tees).
-- Sort orders follow Pink Panther (Laundry 150, tees up to 780); 'custom-tee' keeps 10000.

insert into public.collections (id, name, short_name, tagline, description, featured_product_id, tint, accent, theme, show_on_home, sort_order)
values ('gym', 'Gym Laundry', 'Gym', 'Lift heavy. Laugh harder.', 'Geese on the bench, a gingerbread man on the bar and Santa in the squat rack. Eight gym tees in black and white.', 'flock', '#142d49', '#6b6b6b', 'gym', true, 160);

insert into public.products (id, collection_id, name, description, default_color, sort_order) values
  ('flock', 'gym', 'Flock', 'Flock, a Gym Laundry design on an oversized tee.', 'black', 790),
  ('flatline', 'gym', 'Flatline', 'Flatline, a Gym Laundry design on an oversized tee.', 'black', 800),
  ('gingershred', 'gym', 'Gingershred', 'Gingershred, a Gym Laundry design on an oversized tee.', 'black', 810),
  ('squatmas', 'gym', 'Squatmas', 'Squatmas, a Gym Laundry design on an oversized tee.', 'black', 820),
  ('discipline', 'gym', 'Discipline', 'Discipline, a Gym Laundry design on an oversized tee.', 'black', 830),
  ('glutes', 'gym', 'Glutes', 'Glutes, a Gym Laundry design on an oversized tee.', 'black', 840),
  ('dinosore', 'gym', 'Dinosore', 'Dinosore, a Gym Laundry design on an oversized tee.', 'black', 850),
  ('goosezilla', 'gym', 'Goosezilla', 'Goosezilla, a Gym Laundry design on an oversized tee.', 'black', 860);

insert into public.product_colors (product_id, color, label, sort_order)
select p.id, c.color, c.label, c.sort_order
from public.products p cross join (values ('black', 'Black', 1), ('white', 'White', 2)) as c (color, label, sort_order)
where p.id in ('flock', 'flatline', 'gingershred', 'squatmas', 'discipline', 'glutes', 'dinosore', 'goosezilla')
order by p.sort_order, c.sort_order;

insert into public.product_variants (product_id, color, size)
select pc.product_id, pc.color, s.size
from public.product_colors pc join public.products p on p.id = pc.product_id
cross join (values ('S', 1), ('M', 2), ('L', 3), ('XL', 4), ('XXL', 5)) as s (size, ord)
where pc.product_id in ('flock', 'flatline', 'gingershred', 'squatmas', 'discipline', 'glutes', 'dinosore', 'goosezilla')
order by p.sort_order, pc.sort_order, s.ord;

insert into public.product_prices (product_id, region_code, amount_minor)
select p.id, r.region_code, r.amount_minor
from public.products p cross join (values ('LK', 349900), ('UK', 1999), ('US', 2499)) as r (region_code, amount_minor)
where p.id in ('flock', 'flatline', 'gingershred', 'squatmas', 'discipline', 'glutes', 'dinosore', 'goosezilla')
order by p.sort_order, r.region_code;
