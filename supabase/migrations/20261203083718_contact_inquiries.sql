-- Messages sent from the inquiry form on /contact.
-- Private: no API policies; only the server (secret key) writes and reads them. Reviewed in /admin/inquiries.
create sequence public.inquiry_number_seq start 1001;

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('IN-' || nextval('public.inquiry_number_seq')),
  topic text not null check (topic in ('order', 'sizing', 'custom', 'collab', 'other')),
  full_name text not null check (length(full_name) between 1 and 120),
  phone text check (phone is null or length(phone) between 6 and 30),
  email text check (email is null or (email = lower(email) and length(email) between 3 and 254 and position('@' in email) > 1)),
  order_number text check (order_number is null or length(order_number) between 1 and 40),
  message text not null check (length(message) between 1 and 2000),
  status text not null default 'new' check (status in ('new', 'replied', 'closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (phone is not null or email is not null)
);
create index inquiries_created_at_idx on public.inquiries (created_at desc);

alter table public.inquiries enable row level security;
revoke all on public.inquiries from anon, authenticated;
revoke all on sequence public.inquiry_number_seq from anon, authenticated;
grant select, insert, update on public.inquiries to service_role;
grant usage on sequence public.inquiry_number_seq to service_role;
