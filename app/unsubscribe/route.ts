import { verify } from '@/lib/reminders/links';
import { adminSupabase, restInsert, restPatch, SupabaseRpcError } from '@/lib/supabase/rest';

// Unsubscribe from basket reminders. Opening the link only shows a button, because mail scanners open links.
export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const page = (body: string, status = 200) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe | Cosmic Laundry</title><body style="font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:0 20px;color:#111;line-height:1.6">${body}<p><a href="/" style="color:#111">Back to Cosmic Laundry</a></p>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

function read(request: Request) {
  const q = new URL(request.url).searchParams;
  const email = (q.get('e') ?? '').toLowerCase();
  return verify('unsub', email, q.get('s') ?? '') ? email : null;
}

const invalid = () => page('<h1>That link isn’t valid</h1><p>Reply to the email and we’ll take you off the list.</p>', 400);

export async function GET(request: Request) {
  const email = read(request);
  if (!email) return invalid();
  return page(`<h1>Stop basket reminders?</h1><p>No more reminder emails to ${esc(email)}. Emails about your orders still arrive.</p><form method="post"><button style="background:#111;color:#fff;border:0;border-radius:6px;padding:12px 22px;font-size:15px;cursor:pointer">Unsubscribe</button></form>`);
}

export async function POST(request: Request) {
  const email = read(request);
  const target = adminSupabase();
  if (!email || !target) return invalid();
  try {
    await restInsert(target, 'email_optouts', { email });
  } catch (error) {
    if (!(error instanceof SupabaseRpcError && error.status === 409)) throw error; // already unsubscribed
  }
  // Untick their basket box too, so it matches. Ticking it again opts them back in.
  await restPatch(target, `saved_baskets?email=eq.${encodeURIComponent(email)}`, { remind: false });
  return page('<h1>You’re unsubscribed</h1><p>We won’t send you basket reminders again.</p>');
}
