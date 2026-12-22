import type { Currency, PaymentMethod } from '@/lib/checkout/shared';
import { formatMoney } from '@/lib/checkout/shared';

const LABELS: Record<string, string> = {
  pending: 'Checkout started', confirmed: 'Cash to collect', abandoned: 'Abandoned', paid: 'Paid', failed: 'Payment failed', cancelled: 'Cancelled', fulfilled: 'Paid', refunded: 'Refunded',
  new: 'New', in_review: 'In review', approved: 'Approved', rejected: 'Rejected', completed: 'Completed', replied: 'Replied', closed: 'Closed',
  unfulfilled: 'Order placed', packed: 'Packing', shipped: 'Dispatched', delivered: 'Delivered',
};

/**
 * Payment status as the admin sees it. A cancelled order that was never paid is an abandoned checkout (closed
 * automatically 2 hours after the customer left OnePay, or by hand), not a cancelled order. Cash on delivery orders are
 * real orders from the start, so a cancelled one is always a cancelled order.
 */
export function paymentState(status: string, paidAt: string | null, method?: PaymentMethod): string {
  return status === 'cancelled' && !paidAt && method !== 'cod' ? 'abandoned' : status;
}

/** Pass paidAt for payment statuses, so abandoned checkouts are told apart from cancelled orders. */
export function StatusBadge({ status, paidAt, method }: { status: string; paidAt?: string | null; method?: PaymentMethod }) {
  const shown = paidAt === undefined ? status : paymentState(status, paidAt, method);
  return <span className={`a-badge ${shown}`}>{LABELS[shown] ?? shown}</span>;
}

/** Table rows for checkouts that never became a paid order are greyed out, so real orders stand out. */
export function rowClass(status: string, paidAt: string | null, method?: PaymentMethod): string | undefined {
  return !paidAt && method !== 'cod' && ['pending', 'cancelled', 'failed'].includes(status) ? 'a-row-unpaid' : undefined;
}

export function money(minor: number, currency: Currency) {
  return formatMoney(minor, currency);
}

const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const DATE_LONG = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

export function when(iso: string | null, long = false) {
  return iso ? (long ? DATE_LONG : DATE).format(new Date(iso)) : '—';
}
