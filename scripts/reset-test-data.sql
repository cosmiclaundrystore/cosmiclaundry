-- Clears the test data before the shop opens. Run ONCE, by hand, in the Supabase SQL editor, before the first
-- real order. It cannot be undone and the Free plan has no backups: export the orders first (/admin/orders).
--
-- Removed: all orders, order lines, payment attempts, credits, rewards, service requests, contact inquiries,
--          and every customer account that isn't an admin.
-- Kept:    tees, Laundries, prices, delivery fees, admin accounts, and launch sign-ups (real people may be in it).
-- Not covered by SQL: delete the files in Storage > custom-designs in the dashboard.
begin;

delete from public.credit_ledger;
delete from public.rewards;
delete from public.orders;            -- order lines and payment attempts go with their order
delete from public.service_requests;
delete from public.inquiries;
delete from auth.users u              -- profiles go with their account
where not exists (select 1 from public.admin_users a where a.email = lower(u.email));

-- Order numbers jump to CL-2001 rather than starting over: OnePay has already seen the test references.
alter sequence public.order_number_seq restart with 2001;
alter sequence public.inquiry_number_seq restart;
alter sequence public.service_request_number_seq restart;

commit;
