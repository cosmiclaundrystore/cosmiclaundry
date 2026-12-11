-- One row per email the site has sent (or is sending). The unique (kind, ref) pair stops duplicates:
-- the payment callback, the customer return and the order page can all report the same payment, but the
-- confirmation email must go out once. ref is an order number (CL-1001) or an inquiry number (IN-1001).
-- Private: no API policies; only the server (secret key) writes and reads it.
create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (length(kind) between 1 and 40),
  ref text not null check (length(ref) between 1 and 60),
  to_email text not null,
  created_at timestamptz not null default now(),
  unique (kind, ref)
);
create index email_log_ref_idx on public.email_log (ref);

alter table public.email_log enable row level security;
revoke all on public.email_log from anon, authenticated;
grant select, insert, delete on public.email_log to service_role;
