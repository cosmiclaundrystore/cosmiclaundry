-- Remove the Full Stack tee from the Claude Laundry (never ordered).
delete from public.products where id = 'claude-full-stack';
update public.collections
set description = 'Business plans, therapy and 3am prompts, all handled by Claude. Twelve tees for people who are absolutely right.'
where id = 'claude';
