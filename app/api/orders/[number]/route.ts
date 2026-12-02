import { json, siteUrl } from '@/lib/checkout/http';
import { onepayConfig } from '@/lib/onepay/config';
import { checkOnepayAttempt } from '@/lib/onepay/record';
import { orderStore } from '@/lib/orders/store';

// Order status for the customer's order link (/checkout/complete?order=...&t=...&invoice=...).
// While the order is pending and the page names its payment attempt, OnePay is asked whether it's been paid,
// so the order still updates if OnePay's callback is slow or never arrives.
export async function GET(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const search = new URL(request.url).searchParams;
  const token = search.get('t') ?? '';
  const invoice = search.get('invoice') ?? '';
  if (!token || !/^CL-\d+$/.test(number)) return json({ error: 'not_found' }, 404);
  try {
    const store = orderStore();
    let order = await store.getOrder(number, token);
    if (order?.view.status === 'pending' && invoice.startsWith(`${number}-`)) {
      try {
        const check = await checkOnepayAttempt(onepayConfig(siteUrl(request)), invoice, 'order_page');
        if (check.outcome === 'applied') order = await store.getOrder(number, token);
      } catch (error) {
        console.error('[orders] OnePay status check failed:', error);
      }
    }
    return order ? json({ order: order.view }) : json({ error: 'not_found' }, 404);
  } catch (error) {
    console.error('[orders] status lookup failed:', error);
    return json({ error: 'server_error' }, 500);
  }
}
