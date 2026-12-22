import { BASKET_STORAGE_KEY } from '@/lib/checkout/shared';
import { verify } from '@/lib/reminders/links';
import { adminSupabase, restGet } from '@/lib/supabase/rest';

// The button in a reminder email: puts the tees back in this browser's basket (never replacing one that already has
// something in it) and opens it. The page holds only tee ids, colours, sizes and quantities, no personal details.
export const dynamic = 'force-dynamic';

type Item = { id: string; color: string; size: string; quantity: number };

async function itemsFor(kind: string, id: string): Promise<Item[]> {
  const target = adminSupabase();
  if (!target) return [];
  if (kind === 'cart') {
    const [row] = await restGet<{ items: Item[] }>(target, `saved_baskets?select=items&user_id=eq.${encodeURIComponent(id)}`);
    return row?.items ?? [];
  }
  const [order] = await restGet<{ order_items: { product_id: string | null; color: string; size: string; quantity: number }[] }>(
    target, `orders?select=order_items(product_id,color,size,quantity)&number=eq.${encodeURIComponent(id)}`);
  // Custom tees need their design uploaded again, so they aren't refilled.
  return (order?.order_items ?? []).filter((i) => i.product_id && i.product_id !== 'custom-tee')
    .map((i) => ({ id: i.product_id!, color: i.color.toLowerCase(), size: i.size, quantity: i.quantity }));
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const kind = q.get('k') === 'cart' ? 'cart' : 'order';
  const id = q.get('id') ?? '';
  // If the items can't be read, still open the shop: the basket on this device is untouched.
  const items = verify(kind, id, q.get('s') ?? '') ? await itemsFor(kind, id).catch((error) => { console.error('[reminders] Could not refill a basket:', error); return []; }) : [];
  const json = JSON.stringify(items).replace(/</g, '\\u003c');
  const script = `try{var k=${JSON.stringify(BASKET_STORAGE_KEY)},c=JSON.parse(localStorage.getItem(k)||'[]'),n=${json};if(n.length&&!(Array.isArray(c)&&c.length))localStorage.setItem(k,JSON.stringify(n))}catch(e){}location.replace('/laundries?basket=1')`;
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Opening your basket</title><p>Opening your basket… <a href="/laundries?basket=1">Continue</a></p><script>${script}</script>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}
