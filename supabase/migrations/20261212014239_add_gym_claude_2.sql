-- Batch gym-claude-2 (gym.zip, Claude.zip): 7 new Gym tees and 4 new Claude tees. Manifest: batches/gym-claude-2.json.
-- Left out: Protein Sheikh. Photos: public/assets/products/<id>-{black,white}[-480].webp (image_base stays null).

insert into public.products (id, collection_id, name, description, default_color, sort_order) values
  ('mooscles', 'gym', 'Mooscles', 'Mooscles, a Gym design on an oversized tee.', 'black', 1270),
  ('caffeine', 'gym', 'Caffeine', 'Caffeine, a Gym design on an oversized tee.', 'black', 1280),
  ('lgbtq', 'gym', 'LGBTQ', 'LGBTQ, a Gym design on an oversized tee.', 'black', 1290),
  ('adhd-dumptruck', 'gym', 'ADHD Dumptruck', 'ADHD Dumptruck, a Gym design on an oversized tee.', 'black', 1300),
  ('cortisol-low', 'gym', 'Cortisol Low', 'Cortisol Low, a Gym design on an oversized tee.', 'black', 1310),
  ('cortisol-medium', 'gym', 'Cortisol Medium', 'Cortisol Medium, a Gym design on an oversized tee.', 'black', 1320),
  ('cortisol-high', 'gym', 'Cortisol High', 'Cortisol High, a Gym design on an oversized tee.', 'black', 1330),
  ('claude-board-of-directors', 'claude', 'Board of Directors', 'Board of Directors, a Claude design on an oversized tee.', 'white', 1340),
  ('claude-max-fund', 'claude', 'Claude Max Fund', 'Claude Max Fund, a Claude design on an oversized tee.', 'white', 1350),
  ('claude-executive-team', 'claude', 'Executive Team', 'Executive Team, a Claude design on an oversized tee.', 'white', 1360),
  ('claude-startup-stack', 'claude', 'Startup Stack', 'Startup Stack, a Claude design on an oversized tee.', 'white', 1370);

update public.collections set description = 'Geese on the bench, a gingerbread man on the bar and Santa in the squat rack. Fifteen gym tees in black and white.' where id = 'gym';
update public.collections set description = 'Business plans, therapy and 3am prompts, all handled by Claude. Fifteen tees for people who are absolutely right.' where id = 'claude';

insert into public.product_colors (product_id, color, label, sort_order)
select p.id, c.color, c.label, c.sort_order
from public.products p cross join (values ('black', 'Black', 1), ('white', 'White', 2)) as c (color, label, sort_order)
where p.id in ('mooscles', 'caffeine', 'lgbtq', 'adhd-dumptruck', 'cortisol-low', 'cortisol-medium', 'cortisol-high', 'claude-board-of-directors', 'claude-max-fund', 'claude-executive-team', 'claude-startup-stack')
order by p.sort_order, c.sort_order;

insert into public.product_variants (product_id, color, size)
select pc.product_id, pc.color, s.size
from public.product_colors pc join public.products p on p.id = pc.product_id
cross join (values ('S', 1), ('M', 2), ('L', 3), ('XL', 4), ('XXL', 5)) as s (size, ord)
where pc.product_id in ('mooscles', 'caffeine', 'lgbtq', 'adhd-dumptruck', 'cortisol-low', 'cortisol-medium', 'cortisol-high', 'claude-board-of-directors', 'claude-max-fund', 'claude-executive-team', 'claude-startup-stack')
order by p.sort_order, pc.sort_order, s.ord;

insert into public.product_prices (product_id, region_code, amount_minor)
select p.id, r.region_code, r.amount_minor
from public.products p cross join (values ('LK', 349900), ('UK', 1999), ('US', 2499)) as r (region_code, amount_minor)
where p.id in ('mooscles', 'caffeine', 'lgbtq', 'adhd-dumptruck', 'cortisol-low', 'cortisol-medium', 'cortisol-high', 'claude-board-of-directors', 'claude-max-fund', 'claude-executive-team', 'claude-startup-stack')
order by p.sort_order, r.region_code;
