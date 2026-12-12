-- Megatron Griffin moves to the Meme Laundry and It Doesn't Have to Make Sense (Stewie) to the Gym Laundry;
-- the empty Family Guy Laundry is removed. The Pink Panther Laundry is hidden from the shop (not deleted):
-- tick "Live on the shop" on its admin page to bring it back.
update public.products set collection_id = 'memes', sort_order = 1380 where id = 'megatron';
update public.products set collection_id = 'gym', sort_order = 1370 where id = 'stewie';
delete from public.collections where id = 'family-guy';
update public.collections
set description = 'Geese on the bench, a gingerbread man on the bar and Santa in the squat rack. Nineteen gym tees in black and white.'
where id = 'gym';
update public.collections set is_active = false where id = 'pink-panther';
