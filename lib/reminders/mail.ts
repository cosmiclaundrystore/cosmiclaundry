import 'server-only';
import { esc, layout, p } from '@/lib/email/notify';
import type { Mail } from '@/lib/email/send';
import { unsubscribeLink } from './links';

export type ReminderItem = { name: string; color: string; size: string; quantity: number };

const COPY = {
  order: [
    { subject: 'Your tees are waiting in the wash', title: 'Your order isn’t finished yet', line: 'Your payment didn’t go through, so we haven’t started on your order. Your tees are one step away.' },
    { subject: 'Still thinking it over?', title: 'Still thinking it over?', line: 'We haven’t received a payment for this order. If something went wrong while paying, reply to this email and we’ll help.' },
  ],
  cart: [
    { subject: 'Your tees are waiting in the wash', title: 'You left something behind', line: 'These are still in your laundry basket.' },
    { subject: 'Still thinking it over?', title: 'Still thinking it over?', line: 'Your basket is here when you are. Reply to this email if you have a question about sizing or delivery.' },
    { subject: 'Last reminder about your basket', title: 'One last look?', line: 'This is our last reminder about this basket. We can’t hold items, so sizes may sell out.' },
  ],
} as const;

export function reminderMail(kind: 'order' | 'cart', step: number, to: string, items: ReminderItem[], link: string, total?: string): Mail {
  const copy = COPY[kind][step - 1];
  const describe = (i: ReminderItem) => `${i.name} (${i.color}, ${i.size}) x ${i.quantity}`;
  const unsubscribe = unsubscribeLink(to);
  const button = kind === 'order' ? 'Finish your order' : 'Open your basket';
  const rows = items.map((i) => p(`<strong>${esc(i.name)}</strong> <span style="color:#777">· ${esc(i.color)} · ${esc(i.size)} × ${i.quantity}</span>`)).join('');
  const body = p(esc(copy.line)) + rows + (total ? p(`Order total: <strong>${esc(total)}</strong>`) : '');
  const footer = `<p style="margin:18px 0 0;font-size:12px;color:#777">Don’t want these reminders? <a href="${esc(unsubscribe)}" style="color:#777">Unsubscribe</a>.</p>`;
  return {
    to,
    subject: copy.subject,
    html: layout(copy.title, body, { label: button, href: link }, footer),
    text: `${copy.line}\n\n${items.map(describe).join('\n')}${total ? `\nOrder total: ${total}` : ''}\n\n${button}: ${link}\n\nUnsubscribe: ${unsubscribe}`,
    headers: { 'List-Unsubscribe': `<${unsubscribe}>` },
  };
}
