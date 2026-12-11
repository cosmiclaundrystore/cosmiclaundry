// Categories group several Laundries under one heading in the menu and the shop filters, with their own
// page at /laundries/<category id>. Each Laundry stays a Laundry. To add a series, list its id here.
export const CATEGORIES = [
  {
    id: 'anime',
    name: 'Anime',
    laundries: ['attack-on-titan', 'bleach', 'demon-slayer', 'jujutsu-kaisen', 'naruto', 'one-punch-man'],
  },
];

export const categoryOf = (laundryId: string) => CATEGORIES.find((x) => x.laundries.includes(laundryId));
