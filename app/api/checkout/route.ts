import { json, paymentErrorResponse, readJsonBody, siteUrl } from '@/lib/checkout/http';
import { priceBasket } from '@/lib/checkout/pricing';
import { REGION_COUNTRY, parseBasket, validateCustomer, type PaymentMethod } from '@/lib/checkout/shared';
import { requestRegion } from '@/lib/region';
import { designExists } from '@/lib/custom/designs';
import { startPayment } from '@/lib/checkout/start-payment';
import { CodLimitError, orderStore, RewardUnavailableError } from '@/lib/orders/store';
import { codOffered } from '@/lib/orders/cod';
import { notifyCashOrderPlaced } from '@/lib/email/notify';
import { getCustomer } from '@/lib/account/session';
import { availableReward } from '@/lib/account/data';
import { checkoutFingerprint, readOpenCheckout, rememberOpenCheckout } from '@/lib/checkout/open-checkout';
import { closeUnpaidCheckout } from '@/lib/onepay/recheck';

// Places an order: re-prices the basket on the server, saves a pending order, and opens a OnePay payment.
// Paying again after pressing back on OnePay reuses the same unpaid order when nothing changed; if the basket or
// details changed, the old one is closed (after a last check with OnePay) and a new one is saved.
// Cash on delivery skips OnePay: the order is placed at once and the customer goes straight to its page.

/** The customer's order page. */
const orderPage = (order: { number: string; token: string }) => `/checkout/complete?${new URLSearchParams({ order: order.number, t: order.token })}`;

export async function POST(request: Request) {
  const body = await readJsonBody(request);
  const items = parseBasket(body?.items);
  if (!items) return json({ error: 'invalid_basket', message: 'Your laundry basket could not be read.' }, 400);
  // The shopper's region (LK / UK / US) sets the currency, prices, delivery country and phone format.
  const region = await requestRegion();
  // Checkout is locked to the region it opened with: a region switch mid-checkout means starting again.
  if (body?.region !== region) {
    return json({ error: 'region_changed', message: 'Your shopping region changed while you were checking out, so your basket has been re-priced. Please check the new total and pay again.' }, 409);
  }
  // The shopper must tick "I agree to the Terms & Conditions" before paying.
  if (body?.acceptedTerms !== true) {
    return json({ error: 'terms_required', message: 'Please agree to the Terms & Conditions to continue.' }, 422);
  }
  const { errors, value: details } = validateCustomer((body?.customer ?? {}) as Record<string, unknown>, region);
  if (!details) return json({ error: 'invalid_details', fieldErrors: errors }, 422);

  const method: PaymentMethod = body?.paymentMethod === 'cod' ? 'cod' : 'onepay';

  const country = REGION_COUNTRY[region];
  try {
    if (method === 'cod' && !(await codOffered(region))) {
      return json({ error: 'cod_unavailable', message: 'Cash on delivery isn’t available right now. Please pay online instead.' }, 409);
    }
    // Signed in: the order is linked to the account (credits once delivered), and their reward can be used.
    const customer = await getCustomer();
    const store = orderStore();
    const fingerprint = checkoutFingerprint({ items, region, details, userId: customer?.id ?? null, useReward: body?.useReward === true,
      // A cash order is only reused when the same checkout page sends it twice, so ordering the same tees again later still works.
      ...(method === 'cod' ? { method, checkoutId: String(body?.checkoutId ?? '').slice(0, 60) } : {}) });
    const open = await readOpenCheckout();
    if (open) {
      const existing = await store.getOrder(open.number, open.token).catch(() => null);
      if (method === 'cod' && existing?.view.status === 'confirmed' && open.fingerprint === fingerprint) {
        return json({ redirectUrl: orderPage(open), order: open.number });
      }
      if (existing?.view.status === 'pending') {
        const same = open.fingerprint === fingerprint && existing.view.totalMinor === body?.expectedTotalMinor && existing.view.currency === body?.expectedCurrency;
        const quote = same ? await priceBasket(items, region, { reward: body?.useReward === true }) : null;
        if (quote && !quote.problems.length && quote.totalMinor === existing.view.totalMinor) {
          const redirectUrl = await startPayment({ siteUrl: siteUrl(request), orderNumber: open.number, token: open.token, customer: details });
          return json({ redirectUrl, order: open.number });
        }
        // Something changed: close the old checkout so it doesn't linger (a reward it held comes back).
        const closed = await closeUnpaidCheckout(siteUrl(request), open.number).catch((error) => { console.error('[checkout] Could not close the old checkout:', error); return null; });
        // It turns out they had paid online: show them that order instead of placing a second one for cash.
        if (method === 'cod' && closed === 'paid') return json({ redirectUrl: orderPage(open), order: open.number });
      }
    }
    const rewardId = body?.useReward === true && customer ? await availableReward(customer.id) : null;
    if (body?.useReward === true && !rewardId) {
      return json({ error: 'reward_unavailable', message: 'Your reward isn’t available any more, so it has been taken off. Please check the new total.', quote: await priceBasket(items, region) }, 409);
    }
    const quote = await priceBasket(items, region, { reward: !!rewardId });
    // Never charge a different total from the one shown on the checkout page.
    if (quote.totalMinor !== body?.expectedTotalMinor || quote.currency !== body?.expectedCurrency) {
      return json({ error: 'basket_changed', message: 'Prices in your basket have changed. Please check the new total and pay again.', quote }, 409);
    }
    if (quote.problems.length || !quote.lines.length) {
      return json({ error: 'basket_changed', message: 'Some tees in your basket are no longer available. Please check your order.', quote }, 409);
    }
    // Custom tees: the uploaded design must really be there before we take payment.
    for (const line of quote.lines) {
      if (line.design && !(await designExists(line.design.id))) {
        return json({ error: 'design_missing', message: 'We couldn’t find the design for your custom tee. Please open it from your basket and upload it again.' }, 409);
      }
    }
    const visitorCountry = /^[A-Z]{2}$/.test(request.headers.get('x-vercel-ip-country') ?? '') ? request.headers.get('x-vercel-ip-country') : null;
    const order = await store.createOrder(quote, details, country.code, visitorCountry, customer ? { userId: customer.id, rewardId } : null, method);
    await rememberOpenCheckout({ number: order.number, token: order.token, fingerprint });
    if (method === 'cod') {
      notifyCashOrderPlaced(order.number);
      return json({ redirectUrl: orderPage(order), order: order.number });
    }
    const redirectUrl = await startPayment({
      siteUrl: siteUrl(request),
      orderNumber: order.number,
      token: order.token,
      customer: details,
    });
    return json({ redirectUrl, order: order.number });
  } catch (error) {
    if (error instanceof RewardUnavailableError) {
      return json({ error: 'reward_unavailable', message: 'Your reward was just used on another order, so it has been taken off. Please check the new total.', quote: await priceBasket(items, region) }, 409);
    }
    if (error instanceof CodLimitError) {
      return json({ error: 'cod_limit', message: 'You already have 3 cash on delivery orders waiting to be sent. Please pay online for this one, or wait until one is dispatched.' }, 409);
    }
    return paymentErrorResponse(error, 'place order');
  }
}
