import { mockEnabled, mockNotFound, mockTransactions } from '@/lib/onepay/mock';

// Fake OnePay payment page (ONEPAY_MODE=mock only). Pick an outcome; it sends OnePay's callback (unsigned JSON,
// like OnePay) for a paid outcome, then sends the customer back to transaction_redirect_url.

type Params = { params: Promise<{ id: string }> };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export async function GET(_request: Request, { params }: Params) {
  if (!mockEnabled()) return mockNotFound();
  const tx = mockTransactions().get((await params).id);
  if (!tx || tx.outcome !== 'open') return new Response('This payment has expired.', { status: 404 });
  const b = tx.body;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mock OnePay checkout</title>
<style>body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#eef1f5;color:#1b2430}main{max-width:440px;margin:40px auto;padding:28px;background:#fff;border-radius:10px;box-shadow:0 8px 30px #0001}
.tag{display:inline-block;padding:3px 8px;border-radius:4px;background:#fff3c4;color:#6b5300;font-size:12px;font-weight:600}.amount{font-size:30px;font-weight:700;margin:14px 0}
dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:13px;color:#4b5563}dt{color:#8a94a3}button{display:block;width:100%;margin-top:10px;padding:13px;border:0;border-radius:6px;font:inherit;font-weight:600;cursor:pointer}
.ok{background:#1f7a4d;color:#fff}.no{background:#b3261e;color:#fff}.alt{background:#e3e8ef;color:#1b2430}small{display:block;margin-top:16px;color:#8a94a3;font-size:12px}</style></head>
<body><main><span class="tag">MOCK ONEPAY · TEST ONLY</span>
<div class="amount">${esc(b.currency)} ${esc(Number(b.amount).toFixed(2))}</div>
<dl><dt>Reference</dt><dd>${esc(b.reference)}</dd><dt>Customer</dt><dd>${esc(b.customer_first_name)} ${esc(b.customer_last_name)}</dd><dt>Email</dt><dd>${esc(b.customer_email)}</dd><dt>Phone</dt><dd>${esc(b.customer_phone_number)}</dd></dl>
<form method="post">
<button class="ok" name="outcome" value="pay">Pay</button>
<button class="alt" name="outcome" value="pay_no_callback">Pay, but lose the callback</button>
<button class="no" name="outcome" value="decline">Decline card</button>
<button class="alt" name="outcome" value="cancel">Cancel and go back</button>
</form><small>Stands in for OnePay's payment page while testing locally. No card is charged.</small></main></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

export async function POST(request: Request, { params }: Params) {
  if (!mockEnabled()) return mockNotFound();
  const tx = mockTransactions().get((await params).id);
  if (!tx || tx.outcome !== 'open') return new Response('This payment has expired.', { status: 404 });
  const choice = String((await request.formData()).get('outcome') ?? '');
  tx.outcome = choice === 'pay' || choice === 'pay_no_callback' ? 'paid' : choice === 'decline' ? 'declined' : 'cancelled';
  if (tx.outcome === 'paid') tx.paidOn = new Date().toISOString().slice(0, 19).replace('T', ' ');
  if (choice === 'pay') {
    const callback = `${new URL(request.url).origin}/api/onepay/callback`;
    const response = await fetch(callback, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ transaction_id: tx.id, status: 1, status_message: 'SUCCESS', additional_data: tx.body.additionalData ?? '' }),
      cache: 'no-store',
    });
    console.info(`[mock-onepay] callback ${tx.id} -> ${response.status} ${await response.text()}`);
  }
  return Response.redirect(String(tx.body.transaction_redirect_url), 303);
}
