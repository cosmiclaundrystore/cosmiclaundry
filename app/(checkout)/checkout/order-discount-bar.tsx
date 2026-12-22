'use client';

import { useEffect, useState } from 'react';
import { formatMoney, type Currency } from '@/lib/checkout/shared';

/** Once per page load, so claiming and removing a reward (which hides and shows the bar) doesn't repeat it. */
let cheered = false;

/** /confetti.js is a deferred script, so on a very fast load it may not be there yet. */
function confetti() {
  const fire = () => (window as Window & { CosmicConfetti?: () => void }).CosmicConfetti?.();
  if (document.readyState === 'complete') fire();
  else window.addEventListener('load', fire, { once: true });
}

/** Fills up to the big-order discount, then turns green. The confetti plays as it fills up. */
export function OrderDiscountBar({ subtotalMinor, offer, savedMinor, currency }: { subtotalMinor: number; offer: { fromMinor: number; percent: number }; savedMinor: number; currency: Currency }) {
  const { fromMinor } = offer;
  const unlocked = subtotalMinor >= fromMinor;
  const percent = Math.min(100, (subtotalMinor / fromMinor) * 100);
  const [shown, setShown] = useState(0); // starts empty so the bar is seen filling

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(percent));
    return () => cancelAnimationFrame(frame);
  }, [percent]);

  useEffect(() => {
    if (!unlocked) { cheered = false; return; }
    if (cheered) return;
    // As the bar finishes filling (its slide takes .7s).
    const timer = setTimeout(() => { cheered = true; confetti(); }, 600);
    return () => clearTimeout(timer);
  }, [unlocked]);

  return (
    <div className={`cl-offer co-offer${unlocked ? ' is-unlocked' : ''}`}>
      <p role="status">
        {unlocked
          ? <><strong>You’ve unlocked {offer.percent}% off!</strong> You save {formatMoney(savedMinor, currency)}.</>
          : <>Add <strong>{formatMoney(fromMinor - subtotalMinor, currency)}</strong> more to get {offer.percent}% off your order. <a href="/laundries">Add a tee</a></>}
      </p>
      <div
        className="cl-offer-track"
        role="progressbar"
        aria-label={`Progress to ${offer.percent}% off`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(percent)}
      >
        <span style={{ width: `${shown}%` }} />
      </div>
    </div>
  );
}
