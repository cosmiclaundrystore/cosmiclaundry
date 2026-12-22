'use client';

import { useActionState, useState } from 'react';
import { changePaymentStatus, checkWithOnepay, refundOrder, saveFulfillment } from '@/lib/admin/actions';

const STEPS = [
  { value: 'unfulfilled', label: 'Order placed' },
  { value: 'packed', label: 'Packing' },
  { value: 'shipped', label: 'Dispatched' },
  { value: 'delivered', label: 'Delivered' },
];

const NEXT_LABEL: Record<string, string> = {
  packed: 'Start packing',
  shipped: 'Mark as dispatched',
  delivered: 'Mark as delivered',
};

// What to tell the admin at each step.
const GUIDE: Record<string, string> = {
  unfulfilled: 'Next: pack the order.',
  packed: 'Packed? Add the courier or tracking number, then mark it as dispatched.',
  shipped: 'On its way. Mark it as delivered once the customer has it: that is when they earn their credits.',
  delivered: 'Delivered. Nothing more to do.',
};

// Cash on delivery orders whose cash is still to come.
const CASH_GUIDE: Record<string, (amount: string) => string> = {
  packed: (amount) => `Packed? Tell the courier to collect ${amount}. Add the courier or tracking number, then mark it as dispatched.`,
  shipped: (amount) => `On its way, with ${amount} to collect. Mark it as delivered once the customer has it.`,
  delivered: () => 'Delivered. Record the cash in the Payment box once the courier has paid you: that is when the sale counts and the customer earns their credits.',
};

export function FulfillmentForm(props: {
  number: string; status: string; courier: string | null; tracking: string | null; note: string | null; shippedAt: string | null;
  /** The cash still to collect on a cash on delivery order, or null. */
  cashDue: string | null;
}) {
  const [state, action, pending] = useActionState(saveFulfillment, null);
  const [courier, setCourier] = useState(props.courier ?? '');
  const [tracking, setTracking] = useState(props.tracking ?? '');
  const [note, setNote] = useState(props.note ?? '');
  const fe = state?.fieldErrors ?? {};
  const index = Math.max(0, STEPS.findIndex((s) => s.value === props.status));
  const next = STEPS[index + 1];
  const back = index > 0 && props.status !== 'delivered' ? STEPS[index - 1] : null;
  const done = props.status === 'delivered';
  // Courier and tracking are asked for once packing has started, so they can be pasted when it is dispatched.
  const showTracking = index >= 1;
  // Everything typed here is saved by the step button too. "Save changes" only appears for edits on their own.
  const edited = courier !== (props.courier ?? '') || tracking !== (props.tracking ?? '') || note !== (props.note ?? '');
  return (
    <form action={action} className="a-form">
      <input type="hidden" name="number" value={props.number} />
      <ol className="a-hint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', listStyle: 'none', padding: 0, margin: 0 }} aria-label="Delivery progress">
        {STEPS.map((s, i) => (
          <li key={s.value} aria-current={i === index ? 'step' : undefined} style={{ fontWeight: i === index ? 700 : 400, opacity: i <= index ? 1 : 0.5 }}>
            {i <= index ? '✓ ' : ''}{s.label}{i < STEPS.length - 1 ? ' →' : ''}
          </li>
        ))}
      </ol>
      <p style={{ margin: 0, fontWeight: 500 }}>{props.cashDue && CASH_GUIDE[props.status] ? CASH_GUIDE[props.status](props.cashDue) : GUIDE[props.status]}</p>
      {showTracking && (
        <div className="a-row">
          <label className="a-field">
            <span>Courier</span>
            <input name="courier" value={courier} onChange={(e) => setCourier(e.target.value)} placeholder="e.g. Pronto, Koombiyo" />
          </label>
          <label className={`a-field${fe.tracking_number ? ' invalid' : ''}`}>
            <span>Tracking number</span>
            <input name="tracking_number" value={tracking} onChange={(e) => setTracking(e.target.value)} aria-invalid={!!fe.tracking_number} />
            {fe.tracking_number && <span className="a-error-text">{fe.tracking_number}</span>}
          </label>
        </div>
      )}
      <details open={!!props.note}>
        <summary className="a-small a-muted" style={{ cursor: 'pointer' }}>Private note (only admins see it)</summary>
        <textarea name="admin_note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} style={{ marginTop: 8, width: '100%' }} />
      </details>
      {props.shippedAt && <p className="a-hint" style={{ margin: 0 }}>Dispatched {props.shippedAt}</p>}
      {state?.error && <p className="a-notice error" role="alert">{state.error}</p>}
      {state?.ok && !edited && <p className="a-notice ok" role="status">{state.ok}</p>}
      <div className="a-actions">
        {next && (
          <button className="a-btn" type="submit" name="fulfillment_status" value={next.value} disabled={pending}>
            {pending ? 'Saving…' : NEXT_LABEL[next.value]}
          </button>
        )}
        {edited && (
          <button className="a-btn ghost" type="submit" name="fulfillment_status" value={props.status} disabled={pending}>
            {done ? 'Save note' : 'Save changes without moving on'}
          </button>
        )}
        {back && (
          <button className="a-btn ghost" type="submit" name="fulfillment_status" value={back.value} disabled={pending}>
            Undo: back to {back.label}
          </button>
        )}
      </div>
      <p className="a-hint" style={{ margin: 0 }}>The customer isn’t emailed yet. Send them the tracking number yourself for now.</p>
    </form>
  );
}

type Change = { change: string; label: string; confirm: string; danger?: boolean };

const CHANGES: Record<string, Change[]> = {
  pending: [
    { change: 'mark-paid', label: 'Mark as paid', confirm: 'Mark this order as paid? Only do this if you received the money another way (e.g. bank transfer).' },
    { change: 'cancel', label: 'Close checkout', confirm: 'Close this unpaid checkout? It will show as Abandoned. A reward it was holding goes back to the customer.', danger: true },
  ],
  failed: [
    { change: 'mark-paid', label: 'Mark as paid', confirm: 'Mark this order as paid? Only do this if you received the money another way (e.g. bank transfer).' },
    { change: 'cancel', label: 'Close checkout', confirm: 'Close this unpaid checkout? It will show as Abandoned. A reward it was holding goes back to the customer.', danger: true },
  ],
};

/** Cash on delivery, not collected yet: record the cash once it has been sent out, or cancel it. */
function cashChanges(fulfillment: string, total: string): Change[] {
  const sent = fulfillment === 'shipped' || fulfillment === 'delivered';
  const stock = fulfillment === 'unfulfilled' ? 'The plain tees go back into stock.' : 'The tees are already printed, so they don’t go back into plain-tee stock.';
  const cancel: Change = {
    change: 'cancel-cash',
    label: sent ? 'Customer refused it: cancel' : 'Cancel order',
    confirm: `Cancel this cash on delivery order? ${stock} The customer gets a cancellation email. This can’t be undone.`,
    danger: true,
  };
  return sent ? [{ change: 'cash-collected', label: `Cash collected: ${total}`, confirm: `Record ${total} as collected? The order becomes paid and counts as a sale. Only do this once you have the money.` }, cancel] : [cancel];
}

/**
 * Payment buttons for an unpaid order, in one row. "Check with OnePay" asks OnePay whether the customer paid after all
 * (e.g. they closed OnePay before coming back); the others change the status by hand.
 */
export function PaymentActions({ number, status, paidAt, cod, fulfillment, total }: {
  number: string; status: string; paidAt: string | null; cod: boolean; fulfillment: string; total: string;
}) {
  const [state, action, pending] = useActionState(changePaymentStatus, null);
  const [checkState, checkAction, checking] = useActionState(checkWithOnepay, null);
  const options = status === 'confirmed' ? cashChanges(fulfillment, total) : CHANGES[status] ?? [];
  // Open checkouts, and abandoned ones (closed without a payment) in case the customer paid late.
  const canCheck = status === 'pending' || (status === 'cancelled' && !paidAt && !cod);
  if (options.length === 0 && !canCheck && !state && !checkState) return null;
  const busy = pending || checking;
  return (
    <form action={action} className="a-form" style={{ gap: 12 }}>
      <input type="hidden" name="number" value={number} />
      {[state, checkState].map((s, i) => s?.error
        ? <p key={i} className="a-notice error" role="alert">{s.error}</p>
        : s?.ok ? <p key={i} className="a-notice ok" role="status">{s.ok}</p> : null)}
      <div className="a-actions">
        {canCheck && (
          <button className="a-btn" type="submit" formAction={checkAction} disabled={busy}>
            {checking ? 'Checking…' : 'Check with OnePay'}
          </button>
        )}
        {options.map((o) => (
          <button
            key={o.change}
            className={`a-btn ${o.danger ? 'danger' : 'ghost'}`}
            type="submit"
            name="change"
            value={o.change}
            disabled={busy}
            onClick={(e) => { if (!window.confirm(o.confirm)) e.preventDefault(); }}
          >
            {o.label}
          </button>
        ))}
      </div>
    </form>
  );
}

/**
 * The quick refund. For an order that was paid and then cancelled (or any paid order), "Refund via OnePay" asks OnePay to
 * return the full payment to the customer's card or wallet. "I refunded it another way" only records a refund made outside OnePay.
 */
export function RefundActions({ number, total, refundedAt, refundId, onepayPaid, expectedBy }: {
  number: string; total: string; refundedAt: string | null; refundId: string | null; onepayPaid: boolean; expectedBy: string | null;
}) {
  const [state, action, pending] = useActionState(refundOrder, null);
  if (refundedAt) {
    return (
      <p className="a-notice ok" role="status">
        Refunded {refundedAt}{refundId ? ` · OnePay refund ${refundId}` : ' (outside OnePay)'}. {refundId && expectedBy ? `OnePay usually returns it in 3 to 5 working days: expect it by ${expectedBy} (up to 10 working days for some banks).` : ''}
      </p>
    );
  }
  return (
    <form action={action} className="a-form" style={{ gap: 12 }}>
      <input type="hidden" name="number" value={number} />
      {state?.error && <p className="a-notice error" role="alert">{state.error}</p>}
      {state?.ok && <p className="a-notice ok" role="status">{state.ok}</p>}
      {!state?.ok && (
        <div className="a-actions">
          {onepayPaid && (
            <button
              className="a-btn danger"
              type="submit"
              name="method"
              value="onepay"
              disabled={pending}
              onClick={(e) => { if (!window.confirm(`Refund ${total} to the customer through OnePay? This can’t be undone.`)) e.preventDefault(); }}
            >
              {pending ? 'Refunding…' : `Refund ${total} via OnePay`}
            </button>
          )}
          <button
            className="a-btn ghost"
            type="submit"
            name="method"
            value="manual"
            disabled={pending}
            onClick={(e) => { if (!window.confirm('Only record that this order was refunded? Nothing is sent to OnePay.')) e.preventDefault(); }}
          >
            I refunded it another way
          </button>
        </div>
      )}
    </form>
  );
}
