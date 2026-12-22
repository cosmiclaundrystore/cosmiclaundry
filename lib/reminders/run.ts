import 'server-only';
import { COLORS, formatMoney, type Currency } from '@/lib/checkout/shared';
import { sendOnce } from '@/lib/email/send';
import { onepayConfig } from '@/lib/onepay/config';
import { checkOnepayAttempt } from '@/lib/onepay/record';
import { restGet, type SupabaseTarget } from '@/lib/supabase/rest';
import { BASKET_SCHEDULE, dueStep, ORDER_SCHEDULE, orderedSince, unpaidOrders, withinSendingHours, type OrderFacts } from './due';
import { restoreLink } from './links';
import { reminderMail, type ReminderItem } from './mail';

const HOUR = 3600_000;
/** Someone who has had a series isn't sent another for this long. */
const REST_MS = 7 * 24 * HOUR;

export type Result = { kind: 'order' | 'cart'; ref: string; to: string; step: number; outcome: 'sent' | 'would_send' | 'skipped'; why?: string };
export type Report = { live: boolean; inSendingHours: boolean; results: Result[]; notes: string[] };

type OrderRow = {
  number: string; email: string; user_id: string | null; created_at: string; status: string; payment_method: string; paid_at: string | null;
  currency: Currency; total_minor: number; order_items: { product_id: string | null; product_name: string; color: string; size: string; quantity: number }[];
};
export type BasketItem = { id: string; color: string; size: string; quantity: number };
type BasketRow = { user_id: string; email: string; items: BasketItem[]; updated_at: string };
type LogRow = { kind: string; ref: string; to_email: string; created_at: string };

const enc = encodeURIComponent;
const mask = (email: string) => email.replace(/^(.).*(@.*)$/, '$1***$2');
const facts = (o: OrderRow): OrderFacts => ({
  number: o.number, email: o.email.toLowerCase(), userId: o.user_id, createdAt: Date.parse(o.created_at),
  status: o.status, method: o.payment_method, paidAt: o.paid_at,
});

/** Reads a table that only exists once the reminders migration is applied; null until then. */
async function optional<T>(target: SupabaseTarget, path: string): Promise<T[] | null> {
  try {
    return await restGet<T>(target, path);
  } catch (error) {
    if (/PGRST205|42P01/.test(String(error))) return null;
    throw error;
  }
}

/** Asks OnePay one last time, so someone who has paid is never chased. Throws when OnePay can't be asked. */
async function paidAfterAll(target: SupabaseTarget, siteUrl: string, number: string): Promise<boolean> {
  const attempts = await restGet<{ invoice_id: string }>(
    target,
    `payment_attempts?select=invoice_id,orders!inner(number)&orders.number=eq.${enc(number)}&status=eq.pending&payable_order_id=not.is.null`,
  );
  if (attempts.length) {
    const config = onepayConfig(siteUrl);
    for (const a of attempts) await checkOnepayAttempt(config, a.invoice_id, 'reminder');
  }
  const [order] = await restGet<{ paid_at: string | null }>(target, `orders?select=paid_at&number=eq.${enc(number)}`);
  return !order || !!order.paid_at;
}

/**
 * Finds every reminder that is due and, when `live`, sends it. Without `live` it only reads, and reports what it
 * would send (no OnePay calls, nothing recorded).
 */
export async function runReminders(target: SupabaseTarget, siteUrl: string, live: boolean, now = Date.now()): Promise<Report> {
  const report: Report = { live, inSendingHours: withinSendingHours(now), results: [], notes: [] };
  if (live && !report.inSendingHours) return report;

  const since = new Date(now - BASKET_SCHEDULE.maxAgeHours * HOUR).toISOString();
  const [orderRows, logs, optouts, baskets] = await Promise.all([
    restGet<OrderRow>(target, `orders?select=number,email,user_id,created_at,status,payment_method,paid_at,currency,total_minor,order_items(product_id,product_name,color,size,quantity)&created_at=gte.${enc(since)}&order=created_at.desc&limit=1000`),
    restGet<LogRow>(target, `email_log?select=kind,ref,to_email,created_at&kind=like.remind_*&created_at=gte.${enc(new Date(now - REST_MS).toISOString())}&limit=5000`),
    optional<{ email: string }>(target, 'email_optouts?select=email&limit=10000'),
    optional<BasketRow>(target, `saved_baskets?select=user_id,email,items,updated_at&remind=is.true&updated_at=gte.${enc(since)}&limit=1000`),
  ]);
  if (!optouts || !baskets) {
    report.notes.push('The cart reminders migration is not applied yet.');
    if (live) return report; // without the opt-out list nothing may be sent
  }
  const unsubscribed = new Set((optouts ?? []).map((o) => o.email.toLowerCase()));
  const orders = orderRows.map(facts);

  /** The step due for this series, or why none goes out. */
  async function handle(kind: 'order' | 'cart', ref: string, email: string, start: number, items: ReminderItem[], extra: { total?: string; linkId: string; verifyPayment?: boolean }) {
    const prefix = `remind_${kind}_`;
    const sent = logs.filter((l) => l.ref === ref && l.kind.startsWith(prefix)).map((l) => ({ step: Number(l.kind.slice(prefix.length)), at: Date.parse(l.created_at) }));
    const step = dueStep(kind === 'order' ? ORDER_SCHEDULE : BASKET_SCHEDULE, start, sent, now);
    if (!step) return;
    const result: Result = { kind, ref, to: mask(email), step, outcome: 'skipped' };
    report.results.push(result);
    if (unsubscribed.has(email)) { result.why = 'unsubscribed'; return; }
    if (logs.some((l) => l.to_email.toLowerCase() === email && l.ref !== ref)) { result.why = 'had a reminder series in the last 7 days'; return; }
    if (!items.length) { result.why = 'nothing left to show (sold out, hidden or custom only)'; return; }
    // Counts for the rest of this run too, so one person never gets two series at once.
    const note = () => logs.push({ kind: `${prefix}${step}`, ref, to_email: email, created_at: new Date(now).toISOString() });
    if (!live) { result.outcome = 'would_send'; note(); return; }
    try {
      if (extra.verifyPayment && (await paidAfterAll(target, siteUrl, ref))) { result.why = 'paid'; return; }
      if (!(await sendOnce(`${prefix}${step}`, ref, reminderMail(kind, step, email, items, restoreLink(kind, extra.linkId), extra.total)))) {
        result.why = 'not sent (already sent, or the email service refused it)';
        return;
      }
      result.outcome = 'sent';
      note();
    } catch (error) {
      console.error(`[reminders] ${kind} ${ref} skipped:`, error);
      result.why = 'could not check or send; will try again next hour';
    }
  }

  // Things that can't be bought right now are left out of the emails.
  const [products, soldOutRows] = await Promise.all([
    restGet<{ id: string; name: string }>(target, 'products?select=id,name,collections!products_collection_id_fkey!inner(is_active)&is_active=is.true&collections.is_active=is.true&limit=5000'),
    restGet<{ color: string; size: string }>(target, 'blank_stock?select=color,size&on_hand=eq.0'),
  ]);
  const names = new Map(products.map((x) => [x.id, x.name]));
  const soldOut = new Set(soldOutRows.map((r) => `${r.color}|${r.size}`));
  const available = (items: BasketItem[]): ReminderItem[] =>
    items.filter((i) => i.id !== 'custom-tee' && names.has(i.id) && !soldOut.has(`${i.color.toLowerCase()}|${i.size}`))
      .map((i) => ({ name: names.get(i.id)!, color: COLORS[i.color.toLowerCase() as keyof typeof COLORS] ?? i.color, size: i.size, quantity: i.quantity }));

  // A: ordered but didn't pay.
  for (const o of unpaidOrders(orders)) {
    const row = orderRows.find((r) => r.number === o.number)!;
    const items = available(row.order_items.map((i) => ({ id: i.product_id ?? '', color: i.color, size: i.size, quantity: i.quantity })));
    // The total is only quoted when every line of the order is in the email.
    const total = items.length === row.order_items.length ? formatMoney(row.total_minor, row.currency) : undefined;
    await handle('order', o.number, o.email, o.createdAt, items, { total, linkId: o.number, verifyPayment: true });
  }

  // B: signed in, left a basket.
  for (const b of baskets ?? []) {
    const email = b.email.toLowerCase();
    const changed = Date.parse(b.updated_at);
    if (!b.items.length || orderedSince(orders, { email, userId: b.user_id }, changed)) continue;
    await handle('cart', `${b.user_id}:${Math.floor(changed / 1000)}`, email, changed, available(b.items), { linkId: b.user_id });
  }
  return report;
}
