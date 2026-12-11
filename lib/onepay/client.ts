import 'server-only';
import { createHash } from 'node:crypto';
import type { Currency, CustomerInput } from '@/lib/checkout/shared';
import type { OnepayConfig } from './config';

// OnePay redirect checkout (https://docs.onepay.lk/api-documentation/payment-api):
//   POST /v3/checkout/link/       -> a payment page URL (redirect_url) and OnePay's id (ipg_transaction_id)
//   POST /v3/transaction/status/  -> whether that transaction was paid (status), with amount and currency
// OnePay's docs name these fields but don't show where they sit in the JSON, so they are looked up wherever they are.

export class OnepayRequestError extends Error {
  constructor(message: string, public body?: unknown) { super(message); }
}

/** Amount in rupees (or pounds / dollars) with two decimals, as OnePay wants it: 349900 -> "3499.00". */
export function toOnepayAmount(minor: number): string {
  return (minor / 100).toFixed(2);
}

/** OnePay's request hash: SHA-256 of app_id + currency + amount + hash salt, as hex. */
export function onepayHash(config: OnepayConfig, currency: string, amount: string): string {
  return createHash('sha256').update(`${config.appId}${currency}${amount}${config.hashSalt}`, 'utf8').digest('hex');
}

/**
 * OnePay rejects a reference shorter than 10 characters, and our invoice ids can be as short as "CL-1001-1".
 * The prefix makes it long enough and easy to spot in the OnePay portal. Our own lookups use additionalData
 * (the bare invoice id) and OnePay's transaction id, never this reference.
 */
export function onepayReference(invoiceId: string): string {
  return `COSMIC-${invoiceId}`;
}

/** OnePay wants E.164 phone numbers. LK numbers are stored as 07XXXXXXXX; UK and US are already +44… / +1…. */
export function toE164(phone: string): string {
  return phone.startsWith('0') ? `+94${phone.slice(1)}` : phone;
}

/** Finds the first value stored under `key` anywhere in a JSON response. */
function find(value: unknown, key: string, depth = 0): unknown {
  if (!value || typeof value !== 'object' || depth > 4) return undefined;
  const record = value as Record<string, unknown>;
  if (key in record) return record[key];
  for (const child of Object.values(record)) {
    const found = find(child, key, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

async function call(config: OnepayConfig, path: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`${config.apiUrl}${path}`, {
    method: 'POST',
    headers: { authorization: config.appToken, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const text = await response.text();
  let data: unknown = text;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!response.ok) throw new OnepayRequestError(`OnePay ${path} failed (${response.status})`, data);
  return data;
}

export async function createOnepayPayment(config: OnepayConfig, opts: {
  reference: string;
  amountMinor: number;
  currency: Currency;
  customer: CustomerInput;
  redirectUrl: string;
}): Promise<{ redirectUrl: string; transactionId: string }> {
  const amount = toOnepayAmount(opts.amountMinor);
  const data = await call(config, '/v3/checkout/link/', {
    app_id: config.appId,
    amount: Number(amount),
    currency: opts.currency,
    hash: onepayHash(config, opts.currency, amount),
    reference: onepayReference(opts.reference),
    customer_first_name: opts.customer.firstName,
    customer_last_name: opts.customer.lastName,
    customer_phone_number: toE164(opts.customer.phone),
    customer_email: opts.customer.email,
    transaction_redirect_url: opts.redirectUrl,
    additionalData: opts.reference,
  });
  const redirectUrl = find(data, 'redirect_url');
  const transactionId = find(data, 'ipg_transaction_id');
  if (typeof redirectUrl !== 'string' || !/^https?:\/\//.test(redirectUrl) || typeof transactionId !== 'string' || !transactionId) {
    throw new OnepayRequestError('OnePay did not return a payment page and transaction id', data);
  }
  return { redirectUrl, transactionId };
}

export type OnepayStatus = { paid: boolean; amountMinor: number | null; currency: string | null; raw: unknown };

/** Asks OnePay whether a transaction was paid. This is the only check trusted: return URLs and callbacks aren't signed. */
export async function onepayTransactionStatus(config: OnepayConfig, transactionId: string): Promise<OnepayStatus> {
  const data = await call(config, '/v3/transaction/status/', { app_id: config.appId, onepay_transaction_id: transactionId });
  // The answer may be wrapped ({status: 200, data: {...}}); the payment's own fields are in `data` when it's there.
  const inner = data && typeof data === 'object' && 'data' in data && (data as { data: unknown }).data && typeof (data as { data: unknown }).data === 'object'
    ? (data as { data: Record<string, unknown> }).data
    : (data as Record<string, unknown>);
  const status = inner?.status;
  const amount = Number(inner?.amount);
  return {
    paid: status === true || status === 1 || status === 'true' || status === 'SUCCESS',
    amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : null,
    currency: typeof inner?.currency === 'string' ? inner.currency : null,
    raw: data,
  };
}

export type OnepayRefundReason = 'DUPLICATED' | 'FRAUDULENT' | 'OUT_OF_ORDER' | 'REQUESTED_BY_CUSTOMER' | 'OTHER';
export type OnepayRefund = { refundId: string; status: string; alreadyRequested: boolean };

/**
 * Starts a full refund of a paid OnePay transaction (https://docs.onepay.lk/api-documentation/refund).
 * OnePay only "initiates" it (status refund-initiated): its banking partner then returns the money to the original card
 * or wallet, usually within 3 to 5 working days and up to 10. Only live, paid transactions can be refunded this way,
 * and only one refund is allowed per transaction, so a repeat answers "Refund already requested".
 */
export async function refundOnepayTransaction(config: OnepayConfig, opts: {
  transactionId: string;
  reason: OnepayRefundReason;
  note?: string;
}): Promise<OnepayRefund> {
  try {
    const data = await call(config, '/v3/transaction/refund/', {
      app_id: config.appId,
      onepay_transaction_id: opts.transactionId,
      is_partially: false,
      refund_reason: opts.reason,
      ...(opts.note ? { refund_note: opts.note } : {}),
    });
    const refundId = find(data, 'refund_id');
    const status = find(data, 'status');
    if (refundId === undefined || refundId === null || refundId === '') {
      throw new OnepayRequestError('OnePay did not confirm the refund', data);
    }
    return { refundId: String(refundId), status: typeof status === 'string' ? status : 'refund-initiated', alreadyRequested: false };
  } catch (error) {
    if (error instanceof OnepayRequestError && /already requested/i.test(onepayMessage(error.body))) {
      return { refundId: '', status: 'refund-initiated', alreadyRequested: true };
    }
    throw error;
  }
}

/** OnePay's own error text from a failed response, when there is one. */
export function onepayMessage(body: unknown): string {
  const message = find(body, 'message') ?? find(body, 'error');
  return typeof message === 'string' ? message : '';
}
