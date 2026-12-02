-- Return / exchange requests sent from the Service Request Form on /returns.
-- Private: no API policies; only the server (secret key) writes and reads them. Reviewed in /admin/requests.
create sequence public.service_request_number_seq start 1001;

create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('SR-' || nextval('public.service_request_number_seq')),
  request_type text not null check (request_type in ('exchange', 'refund')),
  order_number text not null check (length(order_number) between 1 and 40),
  full_name text not null check (length(full_name) between 1 and 120),
  phone text not null check (length(phone) between 6 and 30),
  email text check (email is null or (email = lower(email) and length(email) between 3 and 254 and position('@' in email) > 1)),
  received_on date,
  items text not null check (length(items) between 1 and 1000),
  exchange_for text check (exchange_for is null or length(exchange_for) <= 500),
  reason text not null check (length(reason) between 1 and 2000),
  status text not null default 'new' check (status in ('new', 'in_review', 'approved', 'rejected', 'completed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index service_requests_created_at_idx on public.service_requests (created_at desc);

alter table public.service_requests enable row level security;
revoke all on public.service_requests from anon, authenticated;
revoke all on sequence public.service_request_number_seq from anon, authenticated;
grant select, insert, update on public.service_requests to service_role;
grant usage on sequence public.service_request_number_seq to service_role;
