'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cancelOrder } from '@/lib/account/actions';
import { REFUND_DAYS } from '@/lib/orders/refund-timing';

/** "Cancel order" on a new order until it is dispatched. `cash`: cash on delivery, so there is nothing to refund. Asks in a popup that matches the account page, then confirms. */
export function CancelOrder({ number, total, until, cash }: { number: string; total: string; until: number; cash: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [state, action, pending] = useActionState(cancelOrder, null);
  const cancelled = !!state?.ok;
  // The button goes away when the cancel window ends, even if the page stays open. (The server enforces the window too.)
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const left = until - Date.now();
    if (left <= 0) { setExpired(true); return; }
    const timer = setTimeout(() => setExpired(true), left);
    return () => clearTimeout(timer);
  }, [until]);

  // The page only refreshes once the popup is closed, so the confirmation isn't pulled away when the order changes.
  function close() {
    dialog.current?.close();
    if (cancelled) router.refresh();
  }

  if (expired && !cancelled) return null;

  return (
    <div className="ac-cancel">
      <button className="ac-cancel-btn" type="button" onClick={() => dialog.current?.showModal()}>Cancel order</button>
      <span className="ac-muted">You can cancel within 5 minutes of {cash ? 'ordering' : 'paying'}.</span>
      <dialog
        ref={dialog}
        className="ac-dialog"
        aria-labelledby={`ac-cancel-${number}`}
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        onCancel={(e) => { if (pending) e.preventDefault(); }}
        onClose={() => { if (cancelled) router.refresh(); }}
      >
        <div className="ac-dialog-inner">
          <div className="ac-dialog-head">
            <h2 id={`ac-cancel-${number}`}>{cancelled ? 'Order cancelled' : `Cancel order ${number}?`}</h2>
            <button type="button" className="ac-dialog-close" aria-label="Close" onClick={close}>×</button>
          </div>
          {cancelled ? (
            <div className="ac-cancel-body">
              {cash ? <p>{number} is cancelled. There is nothing to pay.</p> : <><p>{number} is cancelled. We’re refunding <strong>{total}</strong> to the card or wallet you paid with.</p>
              <p className="co-hint">Refunds usually reach you in 3 to {REFUND_DAYS.usual} bank working days once we start them, and some banks take up to {REFUND_DAYS.slowest}. Your account will show the refund date.</p></>}
              <button className="cl-button cl-button-primary ac-submit" type="button" onClick={close}>Done</button>
            </div>
          ) : (
            <form action={action} className="ac-cancel-body">
              <input type="hidden" name="number" value={number} />
              {cash
                ? <p>This cancels the whole order, so there is nothing to pay on delivery. It can’t be undone.</p>
                : <p>This cancels the whole order and refunds <strong>{total}</strong> to the card or wallet you paid with. It can’t be undone.</p>}
              <ul className="ac-cancel-points">
                <li>Any reward you used on this order comes back to you.</li>
                {!cash && <li>Refunds take 3 to {REFUND_DAYS.usual} bank working days once we start them.</li>}
              </ul>
              {state?.error && <p className="cl-form-error" role="alert">{state.error}</p>}
              <div className="ac-cancel-actions">
                <button className="cl-button cl-button-primary ac-submit" type="button" onClick={close} disabled={pending}>Keep my order</button>
                <button className="ac-cancel-confirm" type="submit" disabled={pending}>{pending ? 'Cancelling…' : 'Yes, cancel it'}</button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </div>
  );
}
