import type { Metadata } from 'next';
import Link from 'next/link';
import { countNewMessages, overview, type SalesTotals, regionMismatch } from '@/lib/admin/data';
import type { Currency } from '@/lib/checkout/shared';
import { money, rowClass, StatusBadge, when } from './ui';
import { requireAdmin } from '@/lib/admin/auth';
import { requestOrigin } from '@/lib/account/session';
import { recheckRecentPayments } from '@/lib/onepay/recheck';

export const metadata: Metadata = { title: 'Overview' };

function Sales({ label, totals }: { label: string; totals: SalesTotals }) {
  const entries = Object.entries(totals) as [Currency, { minor: number; orders: number }][];
  return (
    <div className="a-stat">
      <div className="a-stat-label">{label}</div>
      {entries.length === 0 ? (
        <div className="a-stat-value">Rs 0<small>No paid orders yet</small></div>
      ) : (
        entries.map(([currency, t]) => (
          <div className="a-stat-value" key={currency}>
            {money(t.minor, currency)}
            <small>{t.orders} paid order{t.orders === 1 ? '' : 's'}</small>
          </div>
        ))
      )}
    </div>
  );
}

export default async function OverviewPage() {
  await requireAdmin();
  // Asks OnePay about recent unpaid checkouts first, so a payment the site missed shows up as paid below.
  const recheck = await recheckRecentPayments(await requestOrigin());
  const [data, fresh] = await Promise.all([overview(), countNewMessages()]);
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Overview</h1>
          <p>Sales are counted when an order is paid. Times are Sri Lanka time.</p>
        </div>
      </div>

      {recheck.paid.length > 0 && (
        <p className="a-notice ok" role="status" style={{ marginBottom: 18 }}>
          Found {recheck.paid.length === 1 ? 'a payment' : `${recheck.paid.length} payments`} the site had missed: {recheck.paid.join(', ')}. Checked with OnePay and marked paid; the order email was sent.
        </p>
      )}
      <div className="a-stats">
        <Sales label="Sales today" totals={data.today} />
        <Sales label="Sales this month" totals={data.month} />
        <Link className="a-stat" href="/admin/orders?status=to-ship">
          <div className="a-stat-label">Paid, waiting to ship</div>
          <div className="a-stat-value">{data.toShip}<small>Open the list →</small></div>
        </Link>
        <Link className="a-stat" href="/admin/orders?status=pending">
          <div className="a-stat-label">Checkouts in progress</div>
          <div className="a-stat-value">{data.awaiting}<small>Went to OnePay, not paid yet. Closed as Abandoned after 2 hours.</small></div>
        </Link>
        <Link className="a-stat" href="/admin/messages?show=new">
          <div className="a-stat-label">New messages</div>
          <div className="a-stat-value">{fresh.contact + fresh.service}<small>{fresh.contact} contact form · {fresh.service} service request</small></div>
        </Link>
      </div>

      <div className="a-two">
        <section>
          <div className="a-head" style={{ marginBottom: 12 }}>
            <h2 className="a-h2" style={{ margin: 0 }}>Latest orders</h2>
            <Link className="a-btn ghost small" href="/admin/orders">All orders</Link>
          </div>
          <div className="a-table-wrap">
            {data.recent.length === 0 ? (
              <p className="a-empty">No orders yet.</p>
            ) : (
              <table className="a-table">
                <thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {data.recent.map((o) => (
                    <tr key={o.number} className={rowClass(o.status, o.paid_at)}>
                      <td><Link className="row-link" href={`/admin/orders/${o.number}`}>{o.number}</Link><div className="a-small a-muted">{when(o.created_at)}</div></td>
                      <td>{o.first_name} {o.last_name}</td>
                      <td><StatusBadge status={o.status} paidAt={o.paid_at} />{regionMismatch(o) && <span className="a-badge check" title={regionMismatch(o) ?? ''} style={{ marginLeft: 6 }}>Check</span>}</td>
                      <td className="num">{money(o.total_minor, o.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section>
          <div className="a-head" style={{ marginBottom: 12 }}>
            <h2 className="a-h2" style={{ margin: 0 }}>Plain tees running low</h2>
            <Link className="a-btn ghost small" href="/admin/analytics/stock">Stock</Link>
          </div>
          <div className="a-table-wrap">
            {data.lowStock.length === 0 ? (
              <p className="a-empty">Nothing is running low. Only sizes you’ve counted on the Stock page are tracked.</p>
            ) : (
              <table className="a-table">
                <thead><tr><th>Plain tee</th><th className="num">Left</th></tr></thead>
                <tbody>
                  {data.lowStock.map((v) => (
                    <tr key={`${v.color}-${v.size}`}>
                      <td><Link className="row-link" href="/admin/analytics/stock" style={{ textTransform: 'capitalize' }}>{v.color} · {v.size}</Link></td>
                      <td className="num"><span className={`a-badge ${v.on_hand === 0 ? 'out' : 'low'}`}>{v.on_hand === 0 ? 'Out' : v.on_hand}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
