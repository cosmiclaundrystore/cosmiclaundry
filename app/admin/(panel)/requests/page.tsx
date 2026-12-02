import type { Metadata } from 'next';
import Link from 'next/link';
import { existingOrderNumbers, listServiceRequests } from '@/lib/admin/data';
import { StatusBadge, when } from '../ui';
import { RequestStatusForm } from './request-form';

export const metadata: Metadata = { title: 'Returns & exchanges' };

const TABS = [
  { value: '', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'in_review', label: 'In review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
];

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const rows = await listServiceRequests(status);
  const orders = await existingOrderNumbers(rows.map((r) => r.order_number));

  return (
    <>
      <div className="a-head">
        <div>
          <h1>Returns &amp; exchanges</h1>
          <p>Requests from the Service Request Form on /returns, newest first. Call the customer, then update the status.</p>
        </div>
      </div>

      <nav className="a-tabs" aria-label="Filter by status">
        {TABS.map((t) => (
          <Link key={t.value} href={t.value ? `/admin/requests?status=${t.value}` : '/admin/requests'} aria-current={(status ?? '') === t.value ? 'true' : undefined}>{t.label}</Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="a-empty">No requests yet.</p>
      ) : (
        <div className="a-grid">
          {rows.map((r) => (
            <article key={r.id} className="a-card a-two">
              <div>
                <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>
                  {r.number} · {r.request_type === 'exchange' ? 'Exchange' : 'Refund'} <StatusBadge status={r.status} />
                </h2>
                <dl className="a-dl">
                  <dt>Sent</dt><dd>{when(r.created_at, true)}</dd>
                  <dt>Order</dt>
                  <dd>
                    {orders.has(r.order_number)
                      ? <Link className="row-link" href={`/admin/orders/${r.order_number}`}>{r.order_number}</Link>
                      : <>{r.order_number} <span className="a-badge check">Order not found</span></>}
                  </dd>
                  <dt>Received on</dt><dd>{r.received_on ?? '—'}</dd>
                  <dt>Name</dt><dd>{r.full_name}</dd>
                  <dt>Phone</dt><dd><a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>{r.phone}</a></dd>
                  <dt>Email</dt><dd>{r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : '—'}</dd>
                  <dt>Items</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{r.items}</dd>
                  {r.exchange_for && <><dt>Wants instead</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{r.exchange_for}</dd></>}
                  <dt>Reason</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{r.reason}</dd>
                </dl>
              </div>
              <RequestStatusForm id={r.id} status={r.status} note={r.admin_note} />
            </article>
          ))}
        </div>
      )}
    </>
  );
}
