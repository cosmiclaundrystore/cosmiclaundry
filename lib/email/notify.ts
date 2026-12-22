import 'server-only';
import { adminSupabase, restGet } from '@/lib/supabase/rest';
import { formatMoney, type Currency } from '@/lib/checkout/shared';
import { refundTimeline } from '@/lib/orders/refund-timing';
import { inBackground, sendOnce, STORE_EMAIL, type Mail } from './send';

// Every email the shop sends. Each notify* function is safe to call from anywhere and as often as you like:
// it returns at once, sends in the background, and sendOnce() keeps each email to one per order (or inquiry).

const SITE = () => (process.env.SITE_URL || 'https://cosmiclaundry.store').replace(/\/+$/, '');
/** Images and links in emails must be public: localhost would show a broken image, so fall back to the real site. */
const SITE_PUBLIC = () => (/localhost|127\.0\.0\.1/.test(SITE()) ? 'https://cosmiclaundry.store' : SITE());
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Order = {
  number: string; status: string; currency: Currency; subtotal_minor: number; shipping_minor: number; discount_minor: number | null; reward_id: string | null; total_minor: number;
  first_name: string; last_name: string; email: string; phone: string;
  address_line1: string; address_line2: string | null; city: string; postcode: string;
  user_id: string | null; courier: string | null; tracking_number: string | null; paid_at: string | null; refund_id?: string | null; refunded_at?: string | null;
  order_items: { product_name: string; color: string; size: string; quantity: number; line_total_minor: number }[];
};

/** `withRefund` also reads the refund columns, which only exist once the refund migration is applied: only the refund email needs them. */
async function loadOrder(number: string, withRefund = false): Promise<Order | null> {
  const target = adminSupabase();
  if (!target) return null; // local dev without Supabase keeps orders in memory: no email
  const rows = await restGet<Order>(
    target,
    `orders?select=number,status,currency,subtotal_minor,shipping_minor,discount_minor,reward_id,total_minor,first_name,last_name,email,phone,address_line1,address_line2,city,postcode,user_id,courier,tracking_number,paid_at${withRefund ? ',refund_id,refunded_at' : ''},order_items(product_name,color,size,quantity,line_total_minor)&number=eq.${encodeURIComponent(number)}`,
  );
  return rows[0] ?? null;
}

// ---------- Layout ----------

export function layout(title: string, bodyHtml: string, cta?: { label: string; href: string }, after = ''): string {
  const button = cta
    ? `<p style="margin:28px 0 0"><a href="${esc(cta.href)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;font-size:14px">${esc(cta.label)}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#f4f4f2;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:10px;padding:32px">
<tr><td>
<p style="margin:0 0 20px"><a href="${SITE_PUBLIC()}" style="text-decoration:none"><img src="${SITE_PUBLIC()}/email/logo.png" width="120" height="120" alt="Cosmic Laundry" style="display:block;border:0;width:120px;height:120px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:#111"></a></p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${esc(title)}</h1>
<div style="font-size:15px;line-height:1.6">${bodyHtml}</div>${button}${after}
<hr style="border:none;border-top:1px solid #e5e5e0;margin:32px 0 16px">
<p style="margin:0;font-size:12px;color:#777;line-height:1.5">Questions? Just reply to this email, or write to ${esc(STORE_EMAIL)}.<br>
<a href="${SITE()}/terms" style="color:#777">Terms</a> · <a href="${SITE()}/privacy" style="color:#777">Privacy</a></p>
</td></tr></table></td></tr></table></body></html>`;
}

export const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;

function itemsHtml(o: Order): string {
  const rows = o.order_items.map((i) =>
    `<tr><td style="padding:6px 0">${esc(i.product_name)} <span style="color:#777">· ${esc(i.color)} · ${esc(i.size)} × ${i.quantity}</span></td><td align="right" style="padding:6px 0;white-space:nowrap">${formatMoney(i.line_total_minor, o.currency)}</td></tr>`).join('');
  const line = (label: string, minor: number, bold = false) =>
    `<tr><td style="padding:4px 0;${bold ? 'font-weight:700;border-top:1px solid #e5e5e0;padding-top:10px' : 'color:#555'}">${label}</td><td align="right" style="padding:4px 0;white-space:nowrap;${bold ? 'font-weight:700;border-top:1px solid #e5e5e0;padding-top:10px' : 'color:#555'}">${formatMoney(minor, o.currency)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 18px;font-size:14px">${rows}`
    + line('Subtotal', o.subtotal_minor)
    + line('Delivery', o.shipping_minor)
    + ((o.discount_minor ?? 0) > 0 ? line(o.reward_id ? 'Reward' : 'Order discount', -(o.discount_minor ?? 0)) : '')
    + line('Total', o.total_minor, true) + '</table>';
}

function itemsText(o: Order): string {
  return o.order_items.map((i) => `- ${i.product_name} (${i.color}, ${i.size}) x ${i.quantity}: ${formatMoney(i.line_total_minor, o.currency)}`).join('\n')
    + `\nTotal: ${formatMoney(o.total_minor, o.currency)}`;
}

const addressLines = (o: Order) => [o.address_line1, o.address_line2, `${o.city} ${o.postcode}`.trim()].filter(Boolean) as string[];
/** Cash on delivery, not collected yet. */
const cashDue = (o: Order) => o.status === 'confirmed';
const accountLink = (o: Order) => (o.user_id ? { label: 'View your orders', href: `${SITE()}/account` } : undefined);

// ---------- Customer emails ----------

function paidMail(o: Order): Mail {
  return {
    to: o.email,
    subject: `Order ${o.number} confirmed`,
    html: layout(`Thank you, ${o.first_name}. Your order is confirmed.`,
      p(`We’ve received your payment for order <strong>${esc(o.number)}</strong> and we’re getting it ready.`)
      + itemsHtml(o)
      + p(`<strong>Delivering to</strong><br>${addressLines(o).map(esc).join('<br>')}`)
      + p('We’ll email you again with a tracking number as soon as it’s on its way.'), accountLink(o)),
    text: `Thank you, ${o.first_name}. Your order ${o.number} is confirmed.\n\n${itemsText(o)}\n\nDelivering to:\n${addressLines(o).join('\n')}\n\nWe'll email you a tracking number when it's on its way.`,
  };
}

function cashOrderMail(o: Order): Mail {
  const amount = formatMoney(o.total_minor, o.currency);
  return {
    to: o.email,
    subject: `Order ${o.number} confirmed: cash on delivery`,
    html: layout(`Thank you, ${o.first_name}. Your order is confirmed.`,
      p(`We’ve got order <strong>${esc(o.number)}</strong> and we’re getting it ready.`)
      + p(`You chose cash on delivery. Please have <strong>${esc(amount)}</strong> ready in cash for the courier.`)
      + itemsHtml(o)
      + p(`<strong>Delivering to</strong><br>${addressLines(o).map(esc).join('<br>')}`)
      + p('We’ll email you again with a tracking number as soon as it’s on its way. If you didn’t place this order, reply to this email and we’ll cancel it.'), accountLink(o)),
    text: `Thank you, ${o.first_name}. Your order ${o.number} is confirmed.\n\nYou chose cash on delivery. Please have ${amount} ready in cash for the courier.\n\n${itemsText(o)}\n\nDelivering to:\n${addressLines(o).join('\n')}\n\nWe'll email you a tracking number when it's on its way. If you didn't place this order, reply to this email and we'll cancel it.`,
  };
}

function shippedMail(o: Order): Mail {
  const via = o.courier ? ` with ${o.courier}` : '';
  const cash = cashDue(o) ? `Please have ${formatMoney(o.total_minor, o.currency)} ready in cash for the courier.` : '';
  return {
    to: o.email,
    subject: `Order ${o.number} is on its way`,
    html: layout('Your order is on its way',
      p(`Order <strong>${esc(o.number)}</strong> has been dispatched${esc(via)}.`)
      + p(`Tracking number: <strong>${esc(o.tracking_number ?? '')}</strong>`)
      + (cash ? p(`<strong>${esc(cash)}</strong>`) : '')
      + p(`<strong>Delivering to</strong><br>${addressLines(o).map(esc).join('<br>')}`), accountLink(o)),
    text: `Order ${o.number} has been dispatched${via}.\nTracking number: ${o.tracking_number ?? ''}\n${cash ? `${cash}\n` : ''}\nDelivering to:\n${addressLines(o).join('\n')}`,
  };
}

function deliveredMail(o: Order): Mail {
  return {
    to: o.email,
    subject: `Order ${o.number} was delivered`,
    html: layout('Your order was delivered', p(`Order <strong>${esc(o.number)}</strong> is marked as delivered. We hope you love it.`) + p('If anything isn’t right, reply to this email and we’ll sort it out.'), accountLink(o)),
    text: `Order ${o.number} is marked as delivered. We hope you love it.\nIf anything isn't right, reply to this email and we'll sort it out.`,
  };
}

function cancelledMail(o: Order): Mail {
  // A cash order that was never paid for: there is nothing to refund, and the shop may have cancelled it.
  if (!o.paid_at) {
    return {
      to: o.email,
      subject: `Order ${o.number} cancelled`,
      html: layout('Your order was cancelled', p(`Order <strong>${esc(o.number)}</strong> has been cancelled. It was cash on delivery, so there is nothing to pay.`) + p('If you weren’t expecting this, reply to this email and we’ll help.'), accountLink(o)),
      text: `Order ${o.number} has been cancelled. It was cash on delivery, so there is nothing to pay.\nIf you weren't expecting this, reply to this email and we'll help.`,
    };
  }
  const amount = formatMoney(o.total_minor, o.currency);
  return {
    to: o.email,
    subject: `Order ${o.number} cancelled`,
    html: layout('Your order was cancelled',
      p(`As you asked, order <strong>${esc(o.number)}</strong> has been cancelled.`)
      + p(`We’ll refund <strong>${esc(amount)}</strong> to the card or wallet you paid with, and email you again when the refund starts.`), accountLink(o)),
    text: `As you asked, order ${o.number} has been cancelled.\nWe'll refund ${amount} to the card or wallet you paid with, and email you again when the refund starts.`,
  };
}

function refundedMail(o: Order): Mail {
  const amount = formatMoney(o.total_minor, o.currency);
  const t = o.refunded_at ? refundTimeline(o.refunded_at) : null;
  const when = o.refund_id && t
    ? `It was started on ${t.started}. Expect it by ${t.usualBy}, though some banks take until ${t.slowestBy}.`
    : 'It has been sent to you directly. If you don’t see it in a few days, reply to this email.';
  return {
    to: o.email,
    subject: `Refund for order ${o.number}`,
    html: layout('Your refund is on its way', p(`We’ve refunded <strong>${esc(amount)}</strong> for order <strong>${esc(o.number)}</strong>.`) + p(esc(when)), accountLink(o)),
    text: `We've refunded ${amount} for order ${o.number}.\n${when}`,
  };
}

// ---------- Store inbox emails ----------

function storeNewOrderMail(o: Order): Mail {
  const title = cashDue(o) ? `New cash on delivery order ${o.number}` : `New paid order ${o.number}`;
  const collect = cashDue(o) ? `Not paid yet: collect ${formatMoney(o.total_minor, o.currency)} in cash on delivery.` : '';
  return {
    to: STORE_EMAIL,
    subject: `New order ${o.number}: ${formatMoney(o.total_minor, o.currency)}${cashDue(o) ? ' (cash on delivery)' : ''}`,
    html: layout(title,
      (collect ? p(`<strong>${esc(collect)}</strong>`) : '') + p(`${esc(o.first_name)} ${esc(o.last_name)} · ${esc(o.email)} · ${esc(o.phone)}`) + itemsHtml(o)
      + p(`<strong>Deliver to</strong><br>${addressLines(o).map(esc).join('<br>')}`), { label: 'Open in admin', href: `${SITE()}/admin/orders/${encodeURIComponent(o.number)}` }),
    text: `${title}\n${collect ? `${collect}\n` : ''}${o.first_name} ${o.last_name} · ${o.email} · ${o.phone}\n\n${itemsText(o)}\n\nDeliver to:\n${addressLines(o).join('\n')}\n\n${SITE()}/admin/orders/${o.number}`,
    replyTo: o.email,
  };
}

// ---------- Triggers ----------

/** A payment succeeded: confirm to the customer and alert the shop. */
export function notifyOrderPaid(number: string): void {
  inBackground(async () => {
    const o = await loadOrder(number);
    if (!o) return;
    await sendOnce('order_confirmed', number, paidMail(o));
    await sendOnce('store_new_order', number, storeNewOrderMail(o));
  });
}

/** A cash on delivery order was placed. Uses the same two email slots as a paid order, so recording the cash later sends nothing more. */
export function notifyCashOrderPlaced(number: string): void {
  inBackground(async () => {
    const o = await loadOrder(number);
    if (!o) return;
    await sendOnce('order_confirmed', number, cashOrderMail(o));
    await sendOnce('store_new_order', number, storeNewOrderMail(o));
  });
}

/** The order moved to a new delivery step. Only dispatched and delivered send an email. */
export function notifyFulfillment(number: string, step: 'shipped' | 'delivered'): void {
  inBackground(async () => {
    const o = await loadOrder(number);
    if (!o) return;
    if (step === 'shipped') await sendOnce('order_shipped', number, shippedMail(o));
    else await sendOnce('order_delivered', number, deliveredMail(o));
  });
}

export function notifyOrderCancelled(number: string): void {
  inBackground(async () => {
    const o = await loadOrder(number);
    if (o) await sendOnce('order_cancelled', number, cancelledMail(o));
  });
}

/** Call after the refund has been recorded, so the email can quote its date. */
export function notifyOrderRefunded(number: string): void {
  inBackground(async () => {
    const o = await loadOrder(number, true);
    if (o && o.refunded_at) await sendOnce('order_refunded', number, refundedMail(o));
  });
}

/** A message from the contact form or an exchange/refund request: tell the shop. */
export function notifyStoreOfMessage(kind: 'inquiry' | 'service_request', number: string, from: { name: string; phone: string | null; email: string | null }, summary: string, body: string): void {
  inBackground(async () => {
    const label = kind === 'inquiry' ? 'inquiry' : 'exchange / refund request';
    const adminPath = kind === 'inquiry' ? 'inquiries' : 'requests';
    const contact = [from.phone, from.email].filter(Boolean).join(' · ');
    await sendOnce(kind, number, {
      to: STORE_EMAIL,
      subject: `New ${label} ${number} from ${from.name}`,
      html: layout(`New ${label} ${number}`, p(`<strong>${esc(from.name)}</strong> · ${esc(contact)}`) + p(esc(summary)) + `<p style="margin:0 0 14px;white-space:pre-wrap;background:#f4f4f2;padding:12px;border-radius:6px">${esc(body)}</p>`,
        { label: 'Open in admin', href: `${SITE()}/admin/${adminPath}` }),
      text: `New ${label} ${number}\n${from.name} · ${contact}\n${summary}\n\n${body}\n\n${SITE()}/admin/${adminPath}`,
      replyTo: from.email ?? undefined,
    });
  });
}
