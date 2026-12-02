import { siteUrl } from '@/lib/checkout/http';
import { onepayConfig } from '@/lib/onepay/config';
import { checkOnepayAttempt } from '@/lib/onepay/record';
import { orderStore } from '@/lib/orders/store';

// OnePay sends the customer here after the payment page (transaction_redirect_url). Nothing on this URL is
// trusted: the payment is checked with OnePay's status API, then the customer sees their order page.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const order = params.get('order') ?? '';
  const token = params.get('t') ?? '';
  const invoice = params.get('invoice') ?? '';
  const site = siteUrl(request);
  const orderPage = `${site}/checkout/complete?${new URLSearchParams({ order, t: token, invoice })}`;
  if (!/^CL-\d+$/.test(order) || !token || !invoice.startsWith(`${order}-`)) return Response.redirect(orderPage, 303);

  try {
    // Only someone holding the order link may trigger the check.
    if (await orderStore().getOrder(order, token)) await checkOnepayAttempt(onepayConfig(site), invoice, 'return');
  } catch (error) {
    // The order page keeps checking, and OnePay's callback records it too.
    console.error('[onepay] Return check failed:', error);
  }
  return Response.redirect(orderPage, 303);
}
