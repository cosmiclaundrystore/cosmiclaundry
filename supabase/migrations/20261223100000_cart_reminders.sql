-- Abandoned-basket reminder emails.
--   saved_baskets   a signed-in customer's basket, kept so they can be reminded about it. Only when they ticked the box.
--   email_optouts   addresses that unsubscribed from reminders.
-- Private: no API policies; only the server (secret key) reads and writes them. What was sent is kept in email_log.
create table public.saved_baskets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (length(email) between 3 and 254),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  remind boolean not null default false,
  updated_at timestamptz not null default now()
);
create index saved_baskets_due_idx on public.saved_baskets (updated_at) where remind;

create table public.email_optouts (
  email text primary key check (length(email) between 3 and 254),
  created_at timestamptz not null default now()
);

alter table public.saved_baskets enable row level security;
alter table public.email_optouts enable row level security;
revoke all on public.saved_baskets, public.email_optouts from anon, authenticated;
grant select, insert, update, delete on public.saved_baskets, public.email_optouts to service_role;
