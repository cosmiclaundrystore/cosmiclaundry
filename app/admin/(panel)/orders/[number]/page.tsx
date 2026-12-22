import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { designLinks, getOrder, productImage, regionMismatch } from '@/lib/admin/data';
import { money, StatusBadge, when } from '../../ui';
import { refundTimeline } from '@/lib/orders/refund-timing';
import { FulfillmentForm, PaymentActions, RefundActions } from './order-forms';

type Params = { number: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  return { title: (await params).number };
}

export default async function OrderPage({ params }: { params: Promise<Params> }) {
  const { number } = await params;
  const order = await getOrder(decodeURIComponent(number));
  if (!order) notFound();
  const paid = order.status === 'paid' || order.status === 'fulfilled';
  // Cash on delivery: packed and sent like a paid order, with the cash still to come.
  const cod = order.payment_method === 'cod';
  const cashDue = order.status === 'confirmed';
  const onepayPaid = order.payment_attempts.some((a) => a.status === 'paid' && !!a.payable_transaction_id);
  // A paid order that was cancelled (by the customer or here) is waiting for its money to go back.
  const needsRefund = order.status === 'cancelled' && !!order.paid_at && !order.refunded_at;
  const canRefund = paid || needsRefund || !!order.refunded_at;
  const mismatch = regionMismatch(order);
  const designs = await designLinks(order.order_items.map((i) => i.design_path));
  const pieces = order.order_items.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <Link className="a-back" href="/admin/orders">← Orders</Link>
      <div className="a-head">
        <div>
          <h1>{order.number}</h1>
          <p>Placed {when(order.created_at, true)}{order.paid_at ? ` · paid ${when(order.paid_at, true)}` : ''}</p>
        </div>
        <div className="a-actions">
          <StatusBadge status={order.status} paidAt={order.paid_at} method={order.payment_method} />
          {(paid || cashDue) && <StatusBadge status={order.fulfillment_status} />}
        </div>
      </div>

      {needsRefund && (
        <p className="a-notice warn" style={{ marginBottom: 18 }}>
          <strong>Cancelled and paid: refund due.</strong> Use “Refund via OnePay” in the Payment box to return {money(order.total_minor, order.currency)} to the customer.
        </p>
      )}
      {mismatch && (
        <p className="a-notice warn" style={{ marginBottom: 18 }}>
          <strong>Check before shipping.</strong> {mismatch} The delivery address must be in {order.country_code}. If it isn’t, refund the
          order in the OnePay portal and mark it refunded here.
        </p>
      )}
      <div className="a-two">
        <div className="a-grid">
          <section className="a-card">
            <h2 className="a-h2">{pieces} piece{pieces === 1 ? '' : 's'}</h2>
            <div className="a-lines">
              {order.order_items.map((item, i) => (
                <div className="a-line" key={i}>
                  {item.products ? <img src={productImage(item.products, item.color)} alt="" loading="lazy" /> : <span />}
                  <div>
                    <div style={{ fontWeight: 500 }}>
                      {item.product_id ? <Link href={`/admin/products/${item.product_id}`}>{item.product_name}</Link> : item.product_name}
                    </div>
                    <div className="a-small a-muted" style={{ textTransform: 'capitalize' }}>
                      {item.color} · Size {item.size} · {item.quantity} × {money(item.unit_price_minor, order.currency)}
                    </div>
                    {item.design_path && (
                      <div className="a-design">
                        {designs[item.design_path] ? (
                          <>
                            <a href={designs[item.design_path]} target="_blank" rel="noreferrer"><img src={designs[item.design_path]} alt="Customer design" /></a>
                            <div>
                              <a className="a-btn ghost small" href={`${designs[item.design_path]}&download=${encodeURIComponent(`${order.number}-design.${item.design_path.split('.').pop()}`)}`}>Download design</a>
                              {item.design_note && <p className="a-design-note">“{item.design_note}”</p>}
                            </div>
                          </>
                        ) : (
                          <p className="a-small a-muted">Design file removed (designs are cleaned up 30 days after delivery).{item.design_note ? ` Note: “${item.design_note}”` : ''}</p>
                        )}
                      </div>
                    )}
                  </div>
                  <div>{money(item.line_total_minor, order.currency)}</div>
                </div>
              ))}
            </div>
            <div className="a-totals">
              <div><span className="a-muted">Subtotal</span><span>{money(order.subtotal_minor, order.currency)}</span></div>
              <div><span className="a-muted">Delivery</span><span>{money(order.shipping_minor, order.currency)}</span></div>
              {order.discount_minor > 0 && <div><span className="a-muted">{order.reward_id ? 'Reward (20% off + free delivery)' : 'Big-order discount'}</span><span>−{money(order.discount_minor, order.currency)}</span></div>}
              <div className="grand"><span>Total</span><span>{money(order.total_minor, order.currency)}</span></div>
            </div>
          </section>

          <section className="a-card">
            <h2 className="a-h2">Delivery</h2>
            {paid || cashDue ? (
              <FulfillmentForm
                number={order.number}
                status={order.fulfillment_status}
                courier={order.courier}
                tracking={order.tracking_number}
                note={order.admin_note}
                cashDue={cashDue ? money(order.total_minor, order.currency) : null}
                shippedAt={order.shipped_at ? when(order.shipped_at, true) : null}
              />
            ) : (
              <p className="a-notice info">{order.status === 'cancelled' ? 'This order was cancelled, so nothing needs packing.' : 'Packing and shipping open once the order is paid.'}</p>
            )}
          </section>

          <section className="a-card">
            <h2 className="a-h2">Payment</h2>
            {cod ? (
              <p className="a-muted">Cash on delivery{cashDue ? <>: <strong>{money(order.total_minor, order.currency)}</strong> still to collect.</> : order.paid_at ? `: cash recorded ${when(order.paid_at, true)}.` : '. No money was collected.'}</p>
            ) : order.payment_attempts.length === 0 ? (
              <p className="a-muted">No payment attempts yet.</p>
            ) : (
              <div className="a-table-wrap" style={{ marginBottom: 16 }}>
                <table className="a-table">
                  <thead><tr><th>Invoice</th><th>Result</th><th>Method</th><th>Transaction</th><th>Started</th></tr></thead>
                  <tbody>
                    {order.payment_attempts.map((a) => (
                      <tr key={a.invoice_id}>
                        <td>{a.invoice_id}</td>
                        <td><StatusBadge status={a.status} /></td>
                        <td>{[a.payment_method, a.card_number_masked].filter(Boolean).join(' ') || '—'}</td>
                        <td className="a-small">{a.payable_transaction_id ?? '—'}</td>
                        <td className="a-muted">{when(a.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PaymentActions number={order.number} status={order.status} paidAt={order.paid_at} cod={cod} fulfillment={order.fulfillment_status} total={money(order.total_minor, order.currency)} />
            {canRefund && (
              <RefundActions
                number={order.number}
                total={money(order.total_minor, order.currency)}
                refundedAt={order.refunded_at ? when(order.refunded_at, true) : null}
                refundId={order.refund_id}
                onepayPaid={onepayPaid}
                expectedBy={order.refunded_at ? refundTimeline(order.refunded_at).usualBy : null}
              />
            )}
          </section>
        </div>

        <aside className="a-grid">
          <section className="a-card">
            <h2 className="a-h2">Customer</h2>
            <dl className="a-dl">
              <dt>Name</dt><dd>{order.first_name} {order.last_name}</dd>
              <dt>Email</dt><dd><a href={`mailto:${order.email}`}>{order.email}</a></dd>
              <dt>Phone</dt><dd><a href={`tel:${order.phone}`}>{order.phone}</a></dd>
              <dt>Connecting from</dt><dd>{order.visitor_country ?? 'Unknown'}</dd>
              <dt>Account</dt><dd>{order.user_id ? 'Signed-in customer (earns credits when delivered)' : 'Guest'}</dd>
            </dl>
          </section>
          <section className="a-card">
            <h2 className="a-h2">Ship to</h2>
            <address style={{ fontStyle: 'normal', lineHeight: 1.7 }}>
              {order.first_name} {order.last_name}<br />
              {order.address_line1}<br />
              {order.address_line2 && <>{order.address_line2}<br /></>}
              {order.city} {order.postcode}<br />
              {order.country_code}
            </address>
            {order.notes && (
              <>
                <h3 className="a-label" style={{ margin: '14px 0 4px', fontWeight: 400 }}>Customer note</h3>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{order.notes}</p>
              </>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
