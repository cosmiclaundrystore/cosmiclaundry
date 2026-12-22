-- Run by hand, once, AFTER the reminder code is deployed. Calls the reminder job every hour.
-- First, in the Supabase dashboard under Vault, add a secret named cron_secret holding the same value as the
-- site's CRON_SECRET. Emails are only sent once the site also has CART_REMINDERS=live.
-- To stop: select cron.unschedule('cart-reminders');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('cart-reminders', '10 * * * *', $$
  select net.http_get(
    url := 'https://cosmiclaundry.store/api/cron/cart-reminders',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 60000
  );
$$);
