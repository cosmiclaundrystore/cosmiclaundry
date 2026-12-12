-- Remove the Executive Roster and Wallet Minimum tees from the Claude Laundry (never ordered).
delete from public.products where id in ('claude-executive-roster', 'claude-wallet-minimum');
update public.collections
set description = 'Business plans, therapy and 3am prompts, all handled by Claude. Thirteen tees for people who are absolutely right.'
where id = 'claude';
