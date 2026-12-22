import { siteUrl } from '@/lib/checkout/http';
import { runReminders } from '@/lib/reminders/run';
import { adminSupabase } from '@/lib/supabase/rest';

// Abandoned-basket reminders, called every hour (supabase/schedule-cart-reminders.sql). It only sends when
// CART_REMINDERS=live; otherwise, or with ?dry=1, it reports what it would send and changes nothing.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  const target = adminSupabase();
  if (!target) return new Response('Supabase is not configured', { status: 500 });
  const live = process.env.CART_REMINDERS === 'live' && new URL(request.url).searchParams.get('dry') !== '1';
  return Response.json(await runReminders(target, siteUrl(request), live));
}
