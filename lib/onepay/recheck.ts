import 'server-only';
import { adminSupabase, restGet } from '@/lib/supabase/rest';
import { onepayConfig } from './config';
import { checkOnepayAttempt } from './record';

// Backup for OnePay's callback. The site normally learns about a payment when the customer comes back from OnePay
// (or from OnePay's callback). If a customer pays and then closes the tab, neither happens and the order stays unpaid.
// This asks OnePay about recent unpaid checkouts and marks the paid ones paid (which also sends the order emails).
// It uses checkOnepayAttempt, so it's safe to run any number of times and never marks anything failed.
// Runs when the admin opens the dashboard or the orders list, when a customer opens their account, from the
// "Check with OnePay" button on an order, and from the daily cron job.

const HOUR = 3600_000;
/** How far back to look. OnePay payments settle within minutes; older unpaid checkouts were abandoned. */
const WINDOW_MS = 48 * HOUR;
/** At most this many OnePay calls per run, newest first. */
const MAX_CHECKS = 25;
/** Pages wait this long at most; checks still running after that finish in the background. */
const PAGE_WAIT_MS = 4000;
/** The admin pages run it at most once a minute (per server instance), so clicking around doesn't call OnePay each time. */
const ADMIN_EVERY_MS = 60_000;
let lastAdminRun = 0;

export type RecheckResult = { checked: number; paid: string[] };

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
    'orders.status=eq.pending',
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
  return withTimeout(run(siteUrl, {}));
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
  return run(siteUrl, { windowMs: 7 * 24 * HOUR });
}
