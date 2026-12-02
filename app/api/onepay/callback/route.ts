import { json, readJsonBody, siteUrl } from '@/lib/checkout/http';
import { onepayConfig } from '@/lib/onepay/config';
import { checkOnepayAttempt } from '@/lib/onepay/record';
import { orderStore } from '@/lib/orders/store';

// OnePay's server-to-server notification. Set this URL (https://<shop>/api/onepay/callback) as the callback URL
// in the App section of the OnePay portal. It sends {transaction_id, status, status_message, additional_data};
// additional_data is our attempt's invoice id. The callback isn't signed, so its status is never trusted:
// the payment is checked with OnePay's status API. Safe to receive more than once.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  const transactionId = typeof body?.transaction_id === 'string' ? body.transaction_id : '';
  const invoice = typeof body?.additional_data === 'string' ? body.additional_data : '';
  if (!transactionId || !/^CL-\d+-\d+$/.test(invoice)) return json({ ok: false }, 400);

  const attempt = await orderStore().findAttempt(invoice);
  if (!attempt || attempt.gatewayId !== transactionId) {
    console.error('[onepay] Callback for an unknown transaction:', { invoice, transactionId });
    return json({ ok: false }, 404);
  }
  try {
    const result = await checkOnepayAttempt(onepayConfig(siteUrl(request)), invoice, 'callback');
    return json({ ok: true, outcome: result.outcome });
  } catch (error) {
    console.error('[onepay] Callback check failed:', error);
    return json({ ok: false }, 500); // let OnePay retry
  }
}
