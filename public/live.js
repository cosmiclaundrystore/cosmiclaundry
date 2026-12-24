(() => {
  const badge = document.querySelector('.site-header .live-count');
  if (!badge) return;

  const total = document.createElement('span');
  const breakdown = document.createElement('small');
  badge.replaceChildren(total, breakdown);

  let pending = false;
  const ping = () => fetch('/api/live', {
    method: 'POST', headers: { 'X-Storefront': 'live' }, signal: AbortSignal.timeout(6000),
  });

  async function readCount() {
    let response = await ping();
    if (response.status === 204) response = await ping();
    if (response.status !== 200) throw new Error('Visitor count unavailable');
    return response.json();
  }

  async function refresh() {
  if (pending) return;
  pending = true;
  try {
    const { count, simulated } = navigator.locks
      ? await navigator.locks.request('cl-live', readCount)
      : await readCount();

    if (!Number.isSafeInteger(count) || count < 1) throw new Error('Invalid live count');

    const hasSimulation = Number.isSafeInteger(simulated) && simulated >= 0 && simulated <= 12;
    const label = `${count + (hasSimulation ? simulated : 0)} Live`;

    if (total.textContent !== label) total.textContent = label;

    breakdown.hidden = true;
    badge.hidden = false;
  } catch {
    badge.hidden = true;
  } finally {
    pending = false;
  }
}

  // Keep open tabs active and resume immediately after browser suspension or reconnection.
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  window.addEventListener('online', refresh);
  setInterval(refresh, 15000);
  refresh();
})();
