// How long a OnePay refund takes (https://docs.onepay.lk/guide/getting-started "Refund Processing Timeframes" and
// https://docs.onepay.lk/user-guide/refunds): 3-5 bank working days to the original card or wallet, and some banks take up
// to 10. Working days are Monday to Friday. Public holidays aren't counted, so the dates are estimates.

export const REFUND_DAYS = { usual: 5, slowest: 10 } as const;

/** The date `days` working days (Mon-Fri) after `from`. */
export function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) left -= 1;
  }
  return d;
}

const FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric' });

/** e.g. "Refund started 12 Dec 2026. Expect it by 18 Dec 2026, or up to 28 Dec 2026 for some banks." */
export function refundTimeline(startedIso: string): { started: string; usualBy: string; slowestBy: string } {
  const start = new Date(startedIso);
  return {
    started: FORMAT.format(start),
    usualBy: FORMAT.format(addWorkingDays(start, REFUND_DAYS.usual)),
    slowestBy: FORMAT.format(addWorkingDays(start, REFUND_DAYS.slowest)),
  };
}

/** Customers can cancel an order for this long after paying (or placing it, for cash on delivery), and only until it is dispatched. */
export const CANCEL_WINDOW_MS = 5 * 60 * 1000;

/** When the customer's cancel window closes, counted from when they paid or placed a cash order. Null without a time. */
export function cancelDeadline(fromIso: string | null): Date | null {
  return fromIso ? new Date(new Date(fromIso).getTime() + CANCEL_WINDOW_MS) : null;
}
