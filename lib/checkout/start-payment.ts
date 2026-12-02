import 'server-only';
import { orderStore } from '@/lib/orders/store';
import { createOnepayPayment } from '@/lib/onepay/client';
import { onepayConfig } from '@/lib/onepay/config';
import type { CustomerInput } from './shared';

/** Opens a new payment attempt for an order and returns OnePay's payment page to send the customer to. */
export async function startPayment(opts: { siteUrl: string; orderNumber: string; token: string; customer: CustomerInput }): Promise<string> {
  const config = onepayConfig(opts.siteUrl); // check OnePay is set up before opening an attempt
  const store = orderStore();
  const attempt = await store.startAttempt(opts.orderNumber);
  const back = new URLSearchParams({ order: opts.orderNumber, t: opts.token, invoice: attempt.invoiceId });
  const { redirectUrl, transactionId } = await createOnepayPayment(config, {
    reference: attempt.invoiceId,
    amountMinor: attempt.amountMinor,
    currency: attempt.currency,
    customer: opts.customer,
    // OnePay sends the customer back here after paying (or giving up); it checks the payment, then shows the order.
    redirectUrl: `${opts.siteUrl}/api/onepay/return?${back}`,
  });
  await store.setAttemptGatewayId(attempt.invoiceId, transactionId);
  return redirectUrl;
}
