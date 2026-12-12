-- Batch archive (archive.zip): 3 new Laundries (Claude, Meme, Seasonal), 40 new tees. Manifest: batches/archive.json.
-- Left out: Claude designs with no white mockup, two racist meme designs, two 9/11 designs.
-- Photos: public/assets/products/<id>-{black,white}[-480].webp (image_base stays null). Sort orders follow Gym (Laundry 160, tees up to 860).

insert into public.collections (id, name, short_name, tagline, description, featured_product_id, tint, accent, theme, show_on_home, sort_order) values
  ('claude', 'Claude Laundry', 'Claude', 'Prompted. Not supervised.', 'Business plans, therapy and 3am prompts, all handled by Claude. Eleven tees for people who are absolutely right.', 'claude-absolutely-right', '#142d49', '#6b6b6b', 'claude', true, 170),
  ('memes', 'Meme Laundry', 'Memes', 'Hard to explain. Easy to wear.', 'Faces, numbers, cigarettes and Charlie Brown. Ten tees for the group chat.', 'her-bow', '#142d49', '#6b6b6b', 'memes', true, 180),
  ('seasonal', 'Seasonal Laundry', 'Seasonal', 'Merry and mildly inappropriate.', 'Santa, elves, reindeer and a goose on the loose. Nineteen Christmas tees for the office party and beyond.', 'santa-i-know-him', '#142d49', '#6b6b6b', 'seasonal', true, 190);

insert into public.products (id, collection_id, name, description, default_color, sort_order, is_seasonal) values
  ('claude-absolutely-right', 'claude', 'Absolutely Right', 'Absolutely Right, a Claude design on an oversized tee.', 'white', 870, false),
  ('claude-business-plan', 'claude', 'Business Plan', 'Business Plan, a Claude design on an oversized tee.', 'white', 880, false),
  ('claude-max', 'claude', 'Claude Max', 'Claude Max, a Claude design on an oversized tee.', 'white', 890, false),
  ('claude-executive-roster', 'claude', 'Executive Roster', 'Executive Roster, a Claude design on an oversized tee.', 'white', 900, false),
  ('claude-full-stack', 'claude', 'Full Stack', 'Full Stack, a Claude design on an oversized tee.', 'white', 910, false),
  ('claude-i-have-claude', 'claude', 'I Have Claude', 'I Have Claude, a Claude design on an oversized tee.', 'white', 920, false),
  ('claude-relationship-status', 'claude', 'Relationship Status', 'Relationship Status, a Claude design on an oversized tee.', 'white', 930, false),
  ('claude-run-my-life', 'claude', 'Run My Life', 'Run My Life, a Claude design on an oversized tee.', 'white', 940, false),
  ('claude-three-am-prompts', 'claude', 'Three AM Prompts', 'Three AM Prompts, a Claude design on an oversized tee.', 'white', 950, false),
  ('claude-usage-limit', 'claude', 'Usage Limit', 'Usage Limit, a Claude design on an oversized tee.', 'white', 960, false),
  ('claude-wallet-minimum', 'claude', 'Wallet Minimum', 'Wallet Minimum, a Claude design on an oversized tee.', 'white', 970, false),
  ('i-come-in-peace', 'memes', 'I Come in Peace', 'I Come in Peace, a Meme design on an oversized tee.', 'black', 980, true),
  ('im-peace', 'memes', 'I''m Peace', 'I''m Peace, a Meme design on an oversized tee.', 'black', 990, true),
  ('lung-term-memory', 'memes', 'Lung Term Memory', 'Lung Term Memory, a Meme design on an oversized tee.', 'black', 1000, false),
  ('good-grief', 'memes', 'Good Grief', 'Good Grief, a Meme design on an oversized tee.', 'black', 1010, false),
  ('her-bow', 'memes', 'Her Bow', 'Her Bow, a Meme design on an oversized tee.', 'black', 1020, false),
  ('his-smirk', 'memes', 'His Smirk', 'His Smirk, a Meme design on an oversized tee.', 'black', 1030, false),
  ('beer-pressure', 'memes', 'Beer Pressure', 'Beer Pressure, a Meme design on an oversized tee.', 'black', 1040, false),
  ('number-6', 'memes', 'Number 6', 'Number 6, a Meme design on an oversized tee.', 'black', 1050, false),
  ('number-7', 'memes', 'Number 7', 'Number 7, a Meme design on an oversized tee.', 'black', 1060, false),
  ('one-missed-puff', 'memes', 'One Missed Puff', 'One Missed Puff, a Meme design on an oversized tee.', 'black', 1070, false),
  ('santa-i-know-him', 'seasonal', 'Santa! I Know Him!', 'Santa! I Know Him!, a Seasonal design on an oversized tee.', 'black', 1080, true),
  ('thats-what-she-said', 'seasonal', 'That''s What She Said', 'That''s What She Said, a Seasonal design on an oversized tee.', 'black', 1090, true),
  ('ya-filthy-animal', 'seasonal', 'Ya Filthy Animal', 'Ya Filthy Animal, a Seasonal design on an oversized tee.', 'black', 1100, true),
  ('co-workers-fault', 'seasonal', 'Co-Worker''s Fault', 'Co-Worker''s Fault, a Seasonal design on an oversized tee.', 'black', 1110, true),
  ('im-just-short', 'seasonal', 'I''m Just Short', 'I''m Just Short, a Seasonal design on an oversized tee.', 'black', 1120, true),
  ('insufficient-evidence', 'seasonal', 'Insufficient Evidence', 'Insufficient Evidence, a Seasonal design on an oversized tee.', 'black', 1130, true),
  ('lookin-like-a-snack', 'seasonal', 'Lookin'' Like a Snack', 'Lookin'' Like a Snack, a Seasonal design on an oversized tee.', 'black', 1140, true),
  ('everything-is-fine', 'seasonal', 'Everything Is Fine', 'Everything Is Fine, a Seasonal design on an oversized tee.', 'black', 1150, true),
  ('the-boss-elf', 'seasonal', 'The Boss Elf', 'The Boss Elf, a Seasonal design on an oversized tee.', 'black', 1160, true),
  ('christmas-pajama-shirt', 'seasonal', 'Christmas Pajama Shirt', 'Christmas Pajama Shirt, a Seasonal design on an oversized tee.', 'black', 1170, true),
  ('being-all-festive', 'seasonal', 'Being All Festive', 'Being All Festive, a Seasonal design on an oversized tee.', 'black', 1180, true),
  ('six-seven', 'seasonal', 'Six Seven', 'Six Seven, a Seasonal design on an oversized tee.', 'black', 1190, true),
  ('the-season-the-reason', 'seasonal', 'The Season, The Reason', 'The Season, The Reason, a Seasonal design on an oversized tee.', 'black', 1200, true),
  ('skibidi-rizzmas', 'seasonal', 'Skibidi Rizzmas', 'Skibidi Rizzmas, a Seasonal design on an oversized tee.', 'black', 1210, true),
  ('merry-christmas', 'seasonal', 'Merry Christmas', 'Merry Christmas, a Seasonal design on an oversized tee.', 'black', 1220, true),
  ('naughty-list', 'seasonal', 'Naughty List', 'Naughty List, a Seasonal design on an oversized tee.', 'black', 1230, true),
  ('merry-christmas-from-shirk', 'seasonal', 'Merry Christmas from Shirk', 'Merry Christmas from Shirk, a Seasonal design on an oversized tee.', 'black', 1240, true),
  ('bronmas', 'seasonal', 'Bronmas', 'Bronmas, a Seasonal design on an oversized tee.', 'black', 1250, true),
  ('festive-goose-on-the-loose', 'seasonal', 'Festive Goose on the Loose', 'Festive Goose on the Loose, a Seasonal design on an oversized tee.', 'black', 1260, true);

insert into public.product_colors (product_id, color, label, sort_order)
select p.id, c.color, c.label, c.sort_order
from public.products p cross join (values ('black', 'Black', 1), ('white', 'White', 2)) as c (color, label, sort_order)
where p.collection_id in ('claude', 'memes', 'seasonal')
order by p.sort_order, c.sort_order;

insert into public.product_variants (product_id, color, size)
select pc.product_id, pc.color, s.size
from public.product_colors pc join public.products p on p.id = pc.product_id
cross join (values ('S', 1), ('M', 2), ('L', 3), ('XL', 4), ('XXL', 5)) as s (size, ord)
where p.collection_id in ('claude', 'memes', 'seasonal')
order by p.sort_order, pc.sort_order, s.ord;

insert into public.product_prices (product_id, region_code, amount_minor)
select p.id, r.region_code, r.amount_minor
from public.products p cross join (values ('LK', 349900), ('UK', 1999), ('US', 2499)) as r (region_code, amount_minor)
where p.collection_id in ('claude', 'memes', 'seasonal')
order by p.sort_order, r.region_code;
