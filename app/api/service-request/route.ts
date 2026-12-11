import { adminSupabase, restInsert, SupabaseRpcError } from '@/lib/supabase/rest';
import { notifyStoreOfMessage } from '@/lib/email/notify';

// Service Request Form on /returns: saves a return or exchange request to public.service_requests
// (server only, secret key). The team reviews them in /admin/requests and contacts the customer.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[\d\s()-]{6,30}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Body = Record<string, unknown>;
const field = (b: Body, key: string, max: number) => (typeof b[key] === 'string' ? (b[key] as string).trim().slice(0, max) : '');

export async function POST(request: Request) {
  // Only from this site's own pages.
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  if ((site && site !== 'same-origin') || (origin && new URL(origin).host !== new URL(request.url).host)) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid', message: 'Please check the form and try again.' }, { status: 400 });
  }
  // Honeypot: a hidden field people never fill in. Pretend it worked so bots move on.
  if (field(body, 'website', 200)) return Response.json({ ok: true, number: 'SR-0000' });

  const type = field(body, 'request_type', 20);
  const order = field(body, 'order_number', 40).toUpperCase();
  const name = field(body, 'full_name', 120);
  const phone = field(body, 'phone', 30);
  const email = field(body, 'email', 254).toLowerCase();
  const received = field(body, 'received_on', 10);
  const items = field(body, 'items', 1000);
  const exchangeFor = field(body, 'exchange_for', 500);
  const reason = field(body, 'reason', 2000);

  const errors: Record<string, string> = {};
  if (type !== 'exchange' && type !== 'refund') errors.request_type = 'Choose exchange or refund.';
  if (!order) errors.order_number = 'Enter your order number.';
  if (!name) errors.full_name = 'Enter your name.';
  if (!PHONE.test(phone)) errors.phone = 'Enter a phone number we can reach you on.';
  if (email && !EMAIL.test(email)) errors.email = 'Enter a valid email address, or leave it empty.';
  if (received && (!DATE.test(received) || Number.isNaN(Date.parse(received)) || Date.parse(received) > Date.now() + 86_400_000)) {
    errors.received_on = 'Enter the date you received your order.';
  }
  if (!items) errors.items = 'Tell us which items (design, colour and size).';
  if (type === 'exchange' && !exchangeFor) errors.exchange_for = 'Tell us what you would like instead.';
  if (!reason) errors.reason = 'Tell us the reason for your request.';
  if (Object.keys(errors).length) {
    return Response.json({ error: 'invalid', message: 'Please check the highlighted fields.', fields: errors }, { status: 400 });
  }

  const target = adminSupabase();
  if (!target) {
    console.error('[service-request] SUPABASE_SECRET_KEY / NEXT_PUBLIC_SUPABASE_URL not set');
    return Response.json({ error: 'server', message: 'Requests are down for a moment. Please call us on 076 131 8353.' }, { status: 500 });
  }
  try {
    const row = await restInsert<{ number: string }>(target, 'service_requests', {
      request_type: type,
      order_number: order,
      full_name: name,
      phone,
      email: email || null,
      received_on: received || null,
      items,
      exchange_for: type === 'exchange' ? exchangeFor : null,
      reason,
    });
    notifyStoreOfMessage('service_request', row.number, { name, phone, email: email || null },
      `${type === 'exchange' ? 'Exchange' : 'Refund'} for order ${order} · Items: ${items}${type === 'exchange' ? ` · Wants: ${exchangeFor}` : ''}`, reason);
    return Response.json({ ok: true, number: row.number }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('[service-request] insert failed', e instanceof SupabaseRpcError ? e.message : e);
    return Response.json({ error: 'server', message: 'That didn’t go through. Please try again, or call us on 076 131 8353.' }, { status: 500 });
  }
}
