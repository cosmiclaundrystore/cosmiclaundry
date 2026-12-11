import 'server-only';
import { adminSupabase, restGet, restPatch } from '@/lib/supabase/rest';
import { onepayConfig } from './config';
import { checkOnepayAttempt } from './record';

// Backup for OnePay's callback. The site normally learns about a payment when the customer comes back from OnePay
// (or from OnePay's callback). If a customer pays and then closes the tab, neither happens and the order stays unpaid.
// This asks OnePay about recent unpaid checkouts and marks the paid ones paid (which also sends the order emails).
// It uses checkOnepayAttempt, so it's safe to run any number of times and never marks anything failed.
// Runs when the admin opens the dashboard or the orders list, when a customer opens their account, from the
// "Check with OnePay" button on an order, and from the daily cron job.
//
// Abandoned checkouts: a checkout still unpaid 2 hours after its last trip to OnePay gets one last check and is then
// closed: status 'cancelled' with no paid_at, shown as "Abandoned". Closing gives back a reward it was holding and
// sends no email. It is still re-checked for a week, so a late payment still becomes a paid order.

const HOUR = 3600_000;
/** How far back to look. OnePay payments settle within minutes; older unpaid checkouts were abandoned. */
const WINDOW_MS = 48 * HOUR;
/** At most this many OnePay calls per run, newest first. */
const MAX_CHECKS = 25;
/** Pages wait this long at most; checks still running after that finish in the background. */
const PAGE_WAIT_MS = 4000;
/** The admin pages run it at most once a minute (per server instance), so clicking around doesn't call OnePay each time. */
const ADMIN_EVERY_MS = 60_000;
/** An unpaid checkout is closed this long after the customer last went to OnePay. */
const ABANDON_AFTER_MS = 2 * HOUR;
let lastAdminRun = 0;

export type RecheckResult = { checked: number; paid: string[]; closed?: string[] };

type Scope = { userId?: string; orderNumber?: string; windowMs?: number };

type Row = { invoice_id: string; orders: { number: string } };

async function run(siteUrl: string, scope: Scope): Promise<RecheckResult> {
  const target = adminSupabase();
  if (!target) return { checked: 0, paid: [] };
  let config;
  try {
    config = onepayConfig(siteUrl);
  } catch {
    return { checked: 0, paid: [] }; // OnePay isn't set up here (e.g. a preview without keys).
  }

  const since = new Date(Date.now() - (scope.windowMs ?? WINDOW_MS)).toISOString();
  const filters = [
    'status=eq.pending',
    'payable_order_id=not.is.null',
    // Open checkouts, and closed ones that were never paid (abandoned), in case the payment came through late.
    'orders.status=in.(pending,cancelled)',
    'orders.paid_at=is.null',
    scope.orderNumber ? `orders.number=eq.${encodeURIComponent(scope.orderNumber)}` : `created_at=gte.${encodeURIComponent(since)}`,
    scope.userId ? `orders.user_id=eq.${encodeURIComponent(scope.userId)}` : '',
  ].filter(Boolean);
  const rows = await restGet<Row>(
    target,
    `payment_attempts?select=invoice_id,orders!inner(number)&${filters.join('&')}&order=created_at.desc&limit=${MAX_CHECKS}`,
  );

  const results = await Promise.allSettled(rows.map((r) => checkOnepayAttempt(config, r.invoice_id, 'recheck')));
  const paid: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      if (r.value.outcome === 'applied') paid.push(rows[i].orders.number);
    } else {
      console.error('[onepay] Re-check failed for', rows[i].invoice_id, r.reason);
    }
  });
  if (paid.length) console.warn('[onepay] Re-check found payments the site had missed:', paid.join(', '));
  return { checked: rows.length, paid };
}

/** Waits for the checks, up to PAGE_WAIT_MS, so a page can show the result without hanging if OnePay is slow. */
async function withTimeout(work: Promise<RecheckResult>): Promise<RecheckResult> {
  const fallback = new Promise<RecheckResult>((resolve) => setTimeout(() => resolve({ checked: 0, paid: [] }), PAGE_WAIT_MS));
  return Promise.race([work.catch((error) => { console.error('[onepay] Re-check failed:', error); return { checked: 0, paid: [] }; }), fallback]);
}

/** Admin dashboard and orders list: every unpaid checkout from the last 48 hours. Callers must be admins. */
export async function recheckRecentPayments(siteUrl: string): Promise<RecheckResult> {
  if (Date.now() - lastAdminRun < ADMIN_EVERY_MS) return { checked: 0, paid: [] };
  lastAdminRun = Date.now();
  return withTimeout(run(siteUrl, {}).then(async (result) => ({ ...result, closed: await closeAbandonedCheckouts(siteUrl) })));
}

/** A customer's account page: only their own unpaid checkouts. */
export async function recheckCustomerPayments(siteUrl: string, userId: string): Promise<RecheckResult> {
  return withTimeout(run(siteUrl, { userId }));
}

/** The "Check with OnePay" button: one order, however old. Callers must be admins. */
export async function recheckOrderPayment(siteUrl: string, orderNumber: string): Promise<RecheckResult> {
  return run(siteUrl, { orderNumber });
}

/** The daily cron job: a wider window, in case nobody opened the admin for a while. */
export async function recheckForCron(siteUrl: string): Promise<RecheckResult> {
  const result = await run(siteUrl, { windowMs: 7 * 24 * HOUR });
  return { ...result, closed: await closeAbandonedCheckouts(siteUrl) };
}

/**
 * Closes one unpaid checkout after a last check with OnePay. 'paid' if OnePay says it was paid after all (it's now a
 * paid order), 'closed' if it was closed, 'not_open' if it wasn't an open checkout.
 */
export async function closeUnpaidCheckout(siteUrl: string, orderNumber: string): Promise<'paid' | 'closed' | 'not_open'> {
  const target = adminSupabase();
  if (!target) return 'not_open';
  const check = await run(siteUrl, { orderNumber });
  if (check.paid.length) return 'paid';
  const rows = await restPatch(target, `orders?number=eq.${encodeURIComponent(orderNumber)}&status=eq.pending`, { status: 'cancelled' });
  return Array.isArray(rows) && rows.length ? 'closed' : 'not_open';
}

/** Closes checkouts nobody has taken to OnePay for ABANDON_AFTER_MS. Returns the order numbers it closed. */
async function closeAbandonedCheckouts(siteUrl: string): Promise<string[]> {
  const target = adminSupabase();
  if (!target) return [];
  const cutoff = Date.now() - ABANDON_AFTER_MS;
  const rows = await restGet<{ number: string; created_at: string; payment_attempts: { created_at: string }[] }>(
    target,
    `orders?select=number,created_at,payment_attempts(created_at)&status=eq.pending&created_at=lt.${encodeURIComponent(new Date(cutoff).toISOString())}&order=created_at.asc&limit=${MAX_CHECKS}`,
  );
  // A customer who retried recently is still checking out, even if the order itself is older.
  const stale = rows.filter((o) => [o.created_at, ...o.payment_attempts.map((a) => a.created_at)].every((t) => new Date(t).getTime() < cutoff));
  const results = await Promise.allSettled(stale.map((o) => closeUnpaidCheckout(siteUrl, o.number)));
  const closed = stale.filter((_, i) => results[i].status === 'fulfilled' && (results[i] as PromiseFulfilledResult<string>).value === 'closed').map((o) => o.number);
  results.forEach((r, i) => { if (r.status === 'rejected') console.error('[checkout] Could not close', stale[i].number, r.reason); });
  return closed;
}
