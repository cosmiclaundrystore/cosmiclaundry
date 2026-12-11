import { adminSupabase, restInsert, SupabaseRpcError } from '@/lib/supabase/rest';
import { notifyStoreOfMessage } from '@/lib/email/notify';

// Inquiry form on /contact: saves the message to public.inquiries (server only, secret key).
// The team reads them in /admin/inquiries and replies by phone, WhatsApp or email.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[\d\s()-]{6,30}$/;
const TOPICS = ['order', 'sizing', 'custom', 'collab', 'other'];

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
  if (field(body, 'website', 200)) return Response.json({ ok: true, number: 'IN-0000' });

  const topic = field(body, 'topic', 20);
  const name = field(body, 'full_name', 120);
  const phone = field(body, 'phone', 30);
  const email = field(body, 'email', 254).toLowerCase();
  const order = field(body, 'order_number', 40).toUpperCase();
  const message = field(body, 'message', 2000);

  const errors: Record<string, string> = {};
  if (!TOPICS.includes(topic)) errors.topic = 'Choose what your message is about.';
  if (!name) errors.full_name = 'Enter your name.';
  if (phone && !PHONE.test(phone)) errors.phone = 'Enter a valid phone number, or leave it empty.';
  if (email && !EMAIL.test(email)) errors.email = 'Enter a valid email address, or leave it empty.';
  if (!phone && !email) errors.phone = 'Give us a phone number or an email so we can reply.';
  if (!message) errors.message = 'Write your message.';
  if (Object.keys(errors).length) {
    return Response.json({ error: 'invalid', message: 'Please check the highlighted fields.', fields: errors }, { status: 400 });
  }

  const target = adminSupabase();
  if (!target) {
    console.error('[inquiry] SUPABASE_SECRET_KEY / NEXT_PUBLIC_SUPABASE_URL not set');
    return Response.json({ error: 'server', message: 'Messages are down for a moment. Please call us on 076 131 8353.' }, { status: 500 });
  }
  try {
    const row = await restInsert<{ number: string }>(target, 'inquiries', {
      topic,
      full_name: name,
      phone: phone || null,
      email: email || null,
      order_number: order || null,
      message,
    });
    notifyStoreOfMessage('inquiry', row.number, { name, phone: phone || null, email: email || null }, `Topic: ${topic}${order ? ` · Order ${order}` : ''}`, message);
    return Response.json({ ok: true, number: row.number }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('[inquiry] insert failed', e instanceof SupabaseRpcError ? e.message : e);
    return Response.json({ error: 'server', message: 'That didn’t go through. Please try again, or call us on 076 131 8353.' }, { status: 500 });
  }
}
