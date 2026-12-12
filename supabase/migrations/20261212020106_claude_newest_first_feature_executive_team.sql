-- Show the four newest Claude tees first (still after the Gym tees in "All tees") and feature Executive Team.
update public.products set sort_order = 861 where id = 'claude-board-of-directors';
update public.products set sort_order = 862 where id = 'claude-max-fund';
update public.products set sort_order = 863 where id = 'claude-executive-team';
update public.products set sort_order = 864 where id = 'claude-startup-stack';
update public.collections set featured_product_id = 'claude-executive-team' where id = 'claude';
