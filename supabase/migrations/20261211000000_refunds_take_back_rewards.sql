-- A refund takes back the credits an order earned. If those credits had already turned into a reward, the balance
-- went negative and the unspent reward stayed usable. Unspent rewards are now taken back too (their 1,000 credits
-- are returned to the balance, which cancels out the shortfall). A reward already spent stays spent: the balance
-- stays negative and later orders pay it off.

create or replace function public.revoke_unearned_rewards(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance integer;
  v_reward uuid;
begin
  perform pg_advisory_xact_lock(hashtext('credits:' || p_user_id::text));
  select coalesce(sum(delta), 0) into v_balance from public.credit_ledger where user_id = p_user_id;
  while v_balance < 0 loop
    select id into v_reward from public.rewards
    where user_id = p_user_id and status = 'available' order by created_at desc limit 1 for update;
    exit when not found;
    delete from public.rewards where id = v_reward;
    insert into public.credit_ledger (user_id, delta, reason, note)
    values (p_user_id, 1000, 'adjustment', 'Reward taken back after a refund');
    v_balance := v_balance + 1000;
  end loop;
end;
$$;
revoke execute on function public.revoke_unearned_rewards(uuid) from public, anon, authenticated;

-- Runs after orders_credit_rules (triggers run in name order), once credits and held rewards have been returned.
create or replace function public.orders_revoke_rewards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.revoke_unearned_rewards(new.user_id);
  return new;
end;
$$;
revoke execute on function public.orders_revoke_rewards() from public, anon, authenticated;

create trigger orders_revoke_rewards
  after update of status on public.orders
  for each row
  when (new.user_id is not null and new.status in ('cancelled', 'refunded') and old.status is distinct from new.status)
  execute function public.orders_revoke_rewards();

-- Put right any account already affected.
select public.revoke_unearned_rewards(user_id) from public.credit_ledger group by user_id having sum(delta) < 0;
