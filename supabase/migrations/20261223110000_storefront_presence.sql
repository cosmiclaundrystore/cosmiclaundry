-- Only the server can register a browser or read the aggregate.
create table public.storefront_presence (
  visitor uuid primary key,
  seen_at timestamptz not null
);
alter table public.storefront_presence enable row level security;
revoke all on public.storefront_presence from public, anon, authenticated;
grant select, insert, update, delete on public.storefront_presence to service_role;

create function public.storefront_live_count(browser_id uuid)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  cutoff timestamptz := statement_timestamp() - interval '45 seconds';
begin
  delete from public.storefront_presence where seen_at < cutoff;
  insert into public.storefront_presence as p (visitor, seen_at)
  values (browser_id, statement_timestamp())
  on conflict (visitor) do update set seen_at = greatest(p.seen_at, excluded.seen_at);

  return (select count(*) from public.storefront_presence where seen_at >= cutoff);
end;
$$;
revoke execute on function public.storefront_live_count(uuid) from public, anon, authenticated;
grant execute on function public.storefront_live_count(uuid) to service_role;
