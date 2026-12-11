import 'server-only';
import { orderStore, type RecordOutcome } from '@/lib/orders/store';
import { onepayTransactionStatus } from './client';
import type { OnepayConfig } from './config';
import { notifyOrderPaid } from '@/lib/email/notify';

export type OnepayCheck = { outcome: RecordOutcome | 'pending' | 'already_settled'; orderNumber: string | null };

/**
 * Checks a payment attempt with OnePay's status API and, when OnePay says it's paid, marks the order paid.
 * Used by the customer's return, OnePay's callback and the order page's polling, so it's safe to run many times.
 * A "not paid" answer is left pending, never marked failed: OnePay doesn't document failure codes, and the payment
 * may still be going through. The customer can try again from the order page.
 */
export async function checkOnepayAttempt(config: OnepayConfig, invoiceId: string, source: string): Promise<OnepayCheck> {
  const store = orderStore();
  const attempt = await store.findAttempt(invoiceId);
  if (!attempt || !attempt.gatewayId) return { outcome: 'unknown_invoice', orderNumber: attempt?.orderNumber ?? null };
  if (attempt.status !== 'pending') return { outcome: 'already_settled', orderNumber: attempt.orderNumber };

  const status = await onepayTransactionStatus(config, attempt.gatewayId);
  if (!status.paid) return { outcome: 'pending', orderNumber: attempt.orderNumber };

  let success = true;
  if (status.amountMinor !== attempt.amountMinor || (status.currency && status.currency !== attempt.currency)) {
    // OnePay says paid, but not what we asked for: never mark the order paid. Needs a manual look.
    console.error('[onepay] Paid amount does not match the order. NOT marking paid.', {
      invoiceId, expected: `${attempt.amountMinor} ${attempt.currency}`, received: `${status.amountMinor} ${status.currency}`,
    });
    success = false;
  }
  const outcome = await store.recordPaymentResult({
    invoiceId,
    success,
    payload: { provider: 'onepay', source, status: status.raw as Record<string, unknown> },
    payableOrderId: attempt.gatewayId,
    payableTransactionId: attempt.gatewayId,
    paymentMethod: 'OnePay',
    cardNumberMasked: null,
    statusCode: success ? 'ONEPAY_PAID' : 'ONEPAY_AMOUNT_MISMATCH',
  });
  if (success && outcome === 'applied') notifyOrderPaid(attempt.orderNumber);
  if (outcome === 'paid_again') {
    console.error('[onepay] A second payment succeeded for an order that was already paid. Refund it in the OnePay portal:', invoiceId);
  }
  return { outcome, orderNumber: attempt.orderNumber };
}
