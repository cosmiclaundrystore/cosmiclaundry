-- A public heartbeat counts one browser for [seen_at, seen_at + 45s).
-- NULL is a read-only snapshot for the admin test panel.
create or replace function public.storefront_live_count(browser_id uuid)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  cutoff timestamptz := statement_timestamp() - interval '45 seconds';
begin
  if browser_id is not null then
    delete from public.storefront_presence where seen_at <= cutoff;
    insert into public.storefront_presence as p (visitor, seen_at)
    values (browser_id, statement_timestamp())
    on conflict (visitor) do update set seen_at = greatest(p.seen_at, excluded.seen_at);
  end if;

  return (select count(*) from public.storefront_presence where seen_at > cutoff);
end;
$$;
revoke execute on function public.storefront_live_count(uuid) from public, anon, authenticated;
grant execute on function public.storefront_live_count(uuid) to service_role;

-- Testers never register as storefront visitors merely by opening the test panel.
create table public.storefront_test_presence (
  visitor uuid primary key,
  seen_at timestamptz not null
);
-- Persist only the affected minute boundaries, without browser IDs.
create table public.storefront_test_minutes (
  tick_at timestamptz primary key
);
alter table public.storefront_test_presence enable row level security;
alter table public.storefront_test_minutes enable row level security;
revoke all on public.storefront_test_presence, public.storefront_test_minutes from public, anon, authenticated;
grant select, insert, update, delete on public.storefront_test_presence, public.storefront_test_minutes to service_role;

create function public.storefront_test_snapshot(browser_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  heartbeat timestamptz := statement_timestamp();
  cutoff timestamptz := heartbeat - interval '45 seconds';
  day_start timestamptz := date_trunc('day', heartbeat, 'Asia/Colombo');
  tick timestamptz := date_trunc('minute', heartbeat, 'Asia/Colombo');
begin
  if browser_id is not null then
    delete from public.storefront_test_presence where seen_at <= cutoff;
    insert into public.storefront_test_presence as p (visitor, seen_at)
    values (browser_id, heartbeat)
    on conflict (visitor) do update set seen_at = greatest(p.seen_at, excluded.seen_at);

    -- A 45s heartbeat covers at most one minute boundary. Record it now so even
    -- a disconnect or reload before the next snapshot cannot rewrite history.
    delete from public.storefront_test_minutes where tick_at < day_start;
    if tick < heartbeat then tick := tick + interval '1 minute'; end if;
    if tick < heartbeat + interval '45 seconds' then
      insert into public.storefront_test_minutes (tick_at) values (tick) on conflict do nothing;
    end if;
  end if;

  return jsonb_build_object(
    'actual', public.storefront_live_count(null),
    'testers', (select count(*) from public.storefront_test_presence where seen_at > cutoff),
    'serverTime', floor(extract(epoch from heartbeat) * 1000)::bigint,
    'activeMinutes', coalesce((
      select jsonb_agg((extract(epoch from (tick_at - day_start)) / 60)::integer order by tick_at)
      from public.storefront_test_minutes
      where tick_at between day_start and heartbeat
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.storefront_test_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.storefront_test_snapshot(uuid) to service_role;
