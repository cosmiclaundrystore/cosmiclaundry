// When a reminder is due. Pure functions with no imports, so they can be checked with a fixed clock.

const HOUR = 3600_000;

export type Schedule = { delaysHours: number[]; maxAgeHours: number };

/** A: ordered but didn't pay. */
export const ORDER_SCHEDULE: Schedule = { delaysHours: [1, 24], maxAgeHours: 48 };
/** B: signed in, left a basket. */
export const BASKET_SCHEDULE: Schedule = { delaysHours: [3, 24, 72], maxAgeHours: 96 };

/** Emails of one series are never closer together than this (a night's wait can bunch them up). */
const MIN_GAP_HOURS = 12;

/** Only between 9am and 9pm in Sri Lanka (UTC+5:30, no daylight saving). */
export function withinSendingHours(now: number): boolean {
  const hour = new Date(now + 5.5 * HOUR).getUTCHours();
  return hour >= 9 && hour < 21;
}

/**
 * Which email of a series to send now (1, 2, …), or null for none.
 * `since` is when the order was placed or the basket last changed; `sent` is what has already gone out.
 */
export function dueStep(schedule: Schedule, since: number, sent: { step: number; at: number }[], now: number): number | null {
  const age = now - since;
  if (age > schedule.maxAgeHours * HOUR) return null; // too old: also keeps the first run from emailing old orders
  const step = schedule.delaysHours.filter((h) => age >= h * HOUR).length;
  if (!step || sent.some((s) => s.step >= step)) return null;
  if (sent.some((s) => now - s.at < MIN_GAP_HOURS * HOUR)) return null;
  return step;
}

export type OrderFacts = { number: string; email: string; userId: string | null; createdAt: number; status: string; method: string; paidAt: string | null };

const bought = (o: OrderFacts) => !!o.paidAt || ['confirmed', 'paid', 'fulfilled', 'refunded'].includes(o.status);
const samePerson = (a: OrderFacts, b: { email: string; userId: string | null }) => a.email === b.email || (!!a.userId && a.userId === b.userId);

/**
 * Unpaid online orders worth a reminder: the newest one per person, and only if they haven't bought anything since
 * (for example by trying again, or choosing cash on delivery).
 */
export function unpaidOrders(orders: OrderFacts[]): OrderFacts[] {
  const newestFirst = [...orders].sort((a, b) => b.createdAt - a.createdAt);
  const picked: OrderFacts[] = [];
  for (const o of newestFirst) {
    if (o.method !== 'onepay' || bought(o) || !['pending', 'failed', 'cancelled'].includes(o.status)) continue;
    if (newestFirst.some((x) => x.createdAt > o.createdAt && bought(x) && samePerson(x, o))) continue;
    if (picked.some((x) => samePerson(x, o))) continue;
    picked.push(o);
  }
  return picked;
}

/** A saved basket is left alone once its owner has placed any order since it last changed (scenario A takes over). */
export function orderedSince(orders: OrderFacts[], owner: { email: string; userId: string }, since: number): boolean {
  return orders.some((o) => o.createdAt >= since && samePerson(o, owner));
}
