-- Clears the test data before the shop opens. Run ONCE, by hand, in the Supabase SQL editor, before the first
-- real order. It cannot be undone and the Free plan has no backups: export the orders first (/admin/orders,
-- Download CSV) if you want a copy.
--
-- Removed: all orders (with their order lines and payment attempts), credits, rewards, the sent-email log,
--          service requests, contact inquiries, and every customer account that isn't an admin.
-- Kept:    tees, Laundries, prices, colours and sizes, delivery fees, tee photos, admin accounts,
--          and launch sign-ups (real people who asked to hear about the launch).
-- Not covered by SQL: delete the files in Storage > custom-designs in the Supabase dashboard (test uploads).
begin;

delete from public.credit_ledger;
delete from public.rewards;
delete from public.orders;            -- order lines and payment attempts go with their order
delete from public.email_log;         -- otherwise test emails count as "already sent"
delete from public.service_requests;
delete from public.inquiries;
delete from auth.users u              -- customer profiles go with their account
where not exists (select 1 from public.admin_users a where a.email = lower(u.email));

-- Optional: your own test sign-ups on the coming-soon page. Fill in the addresses and remove the "--" to run it.
-- delete from public.launch_signups where email in ('you@example.com');

-- Order numbers jump to CL-2001 rather than starting over: OnePay has already seen the test references.
alter sequence public.order_number_seq restart with 2001;
alter sequence public.inquiry_number_seq restart;
alter sequence public.service_request_number_seq restart;

commit;

-- Check: every count should be 0 except products (129 tees) and launch_signups.
select
  (select count(*) from public.orders) as orders,
  (select count(*) from public.credit_ledger) as credits,
  (select count(*) from public.email_log) as emails,
  (select count(*) from public.inquiries) as inquiries,
  (select count(*) from public.service_requests) as service_requests,
  (select count(*) from auth.users) as accounts_left_admins_only,
  (select count(*) from public.products) as products,
  (select count(*) from public.launch_signups) as launch_signups;
