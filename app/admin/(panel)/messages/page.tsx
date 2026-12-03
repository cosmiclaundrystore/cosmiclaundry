import type { Metadata } from 'next';
import Link from 'next/link';
import { existingOrderNumbers, INQUIRY_TOPICS, listInquiries, listServiceRequests, type Inquiry, type ServiceRequest } from '@/lib/admin/data';
import { StatusBadge, when } from '../ui';
import { InquiryStatusForm } from '../inquiries/inquiry-form';
import { RequestStatusForm } from '../requests/request-form';

export const metadata: Metadata = { title: 'Messages' };

// Both customer forms in one list, newest first. Every card says which form it came from:
//   Contact form          → /contact (questions, sizing, custom designs, collabs)
//   Service request form  → /returns (exchanges and refunds for an order)
type Form = 'contact' | 'service';
type Item = { form: 'contact'; at: string; row: Inquiry } | { form: 'service'; at: string; row: ServiceRequest };

const FORMS = [
  { value: '', label: 'All messages' },
  { value: 'contact', label: 'Contact form' },
  { value: 'service', label: 'Service request form' },
];

/** wa.me wants the number in international form without '+': 076… → 9476…. */
function whatsapp(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits.startsWith('0') ? `94${digits.slice(1)}` : digits}`;
}

function Phone({ phone }: { phone: string | null }) {
  if (!phone) return <>—</>;
  return <><a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a> · <a href={whatsapp(phone)} target="_blank" rel="noopener">WhatsApp</a></>;
}

function OrderLink({ number, found }: { number: string; found: boolean }) {
  return found
    ? <Link className="row-link" href={`/admin/orders/${number}`}>{number}</Link>
    : <>{number} <span className="a-badge check">Order not found</span></>;
}

function href(form: string, show: string) {
  const q = new URLSearchParams();
  if (form) q.set('form', form);
  if (show) q.set('show', show);
  const s = q.toString();
  return s ? `/admin/messages?${s}` : '/admin/messages';
}

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ form?: string; show?: string }> }) {
  const params = await searchParams;
  const form = (params.form === 'contact' || params.form === 'service' ? params.form : '') as Form | '';
  const show = params.show === 'new' ? 'new' : '';
  const status = show || undefined;

  const [inquiries, requests] = await Promise.all([
    form === 'service' ? [] : listInquiries(status),
    form === 'contact' ? [] : listServiceRequests(status),
  ]);
  const items: Item[] = [
    ...inquiries.map((row) => ({ form: 'contact' as const, at: row.created_at, row })),
    ...requests.map((row) => ({ form: 'service' as const, at: row.created_at, row })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const orders = await existingOrderNumbers([
    ...requests.map((r) => r.order_number),
    ...inquiries.flatMap((r) => (r.order_number ? [r.order_number] : [])),
  ]);

  return (
    <>
      <div className="a-head">
        <div>
          <h1>Messages</h1>
          <p>Everything customers send from the website, newest first. Each card shows which form it came from. Reply to the customer, then update the status.</p>
        </div>
      </div>

      <dl className="a-form-key">
        <div><dt><span className="a-src contact">Contact form</span></dt><dd>From the Contact page: questions, sizing, custom designs and collabs.</dd></div>
        <div><dt><span className="a-src service">Service request form</span></dt><dd>From the Returns page: an exchange or refund for an order.</dd></div>
      </dl>

      <nav className="a-tabs" aria-label="Filter by form">
        {FORMS.map((f) => (
          <Link key={f.value} href={href(f.value, show)} aria-current={form === f.value ? 'true' : undefined}>{f.label}</Link>
        ))}
        <span className="a-tabs-gap" />
        <Link href={href(form, show ? '' : 'new')} aria-current={show ? 'true' : undefined}>{show ? '✓ New only' : 'New only'}</Link>
      </nav>

      {items.length === 0 ? (
        <p className="a-empty">{show ? 'No new messages.' : 'No messages yet.'}</p>
      ) : (
        <div className="a-grid">
          {items.map((item) => item.form === 'contact' ? (
            <article key={item.row.id} className={`a-card a-two a-msg contact`}>
              <div>
                <p className="a-msg-src"><span className="a-src contact">Contact form</span> <span className="a-muted a-small">from the Contact page</span></p>
                <h2 className="a-msg-title">
                  {item.row.number} · {INQUIRY_TOPICS[item.row.topic] ?? item.row.topic} <StatusBadge status={item.row.status} />
                </h2>
                <dl className="a-dl">
                  <dt>Sent</dt><dd>{when(item.row.created_at, true)}</dd>
                  <dt>Name</dt><dd>{item.row.full_name}</dd>
                  <dt>Phone</dt><dd><Phone phone={item.row.phone} /></dd>
                  <dt>Email</dt><dd>{item.row.email ? <a href={`mailto:${item.row.email}`}>{item.row.email}</a> : '—'}</dd>
                  {item.row.order_number && <><dt>Order</dt><dd><OrderLink number={item.row.order_number} found={orders.has(item.row.order_number)} /></dd></>}
                  <dt>Message</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{item.row.message}</dd>
                </dl>
              </div>
              <InquiryStatusForm id={item.row.id} status={item.row.status} note={item.row.admin_note} />
            </article>
          ) : (
            <article key={item.row.id} className={`a-card a-two a-msg service`}>
              <div>
                <p className="a-msg-src"><span className="a-src service">Service request form</span> <span className="a-muted a-small">from the Returns page</span></p>
                <h2 className="a-msg-title">
                  {item.row.number} · {item.row.request_type === 'exchange' ? 'Exchange' : 'Refund'} <StatusBadge status={item.row.status} />
                </h2>
                <dl className="a-dl">
                  <dt>Sent</dt><dd>{when(item.row.created_at, true)}</dd>
                  <dt>Order</dt><dd><OrderLink number={item.row.order_number} found={orders.has(item.row.order_number)} /></dd>
                  <dt>Received on</dt><dd>{item.row.received_on ?? '—'}</dd>
                  <dt>Name</dt><dd>{item.row.full_name}</dd>
                  <dt>Phone</dt><dd><Phone phone={item.row.phone} /></dd>
                  <dt>Email</dt><dd>{item.row.email ? <a href={`mailto:${item.row.email}`}>{item.row.email}</a> : '—'}</dd>
                  <dt>Items</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{item.row.items}</dd>
                  {item.row.exchange_for && <><dt>Wants instead</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{item.row.exchange_for}</dd></>}
                  <dt>Reason</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{item.row.reason}</dd>
                </dl>
              </div>
              <RequestStatusForm id={item.row.id} status={item.row.status} note={item.row.admin_note} />
            </article>
          ))}
        </div>
      )}
    </>
  );
}
