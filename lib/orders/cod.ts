import 'server-only';
import { COD_REGIONS, type RegionCode } from '@/lib/checkout/shared';
import { adminSupabase, restGet } from '@/lib/supabase/rest';

// Cash on delivery needs the payment_method column (supabase/migrations/*_cash_on_delivery.sql). Until that migration is
// applied the checkout doesn't offer it, and the admin and account pages leave the column out of what they read.

const RETRY_MS = 60_000;
let ready = false;
let checkedAt = 0;

/** Whether the database can save cash orders. A yes is remembered; a no is checked again about once a minute. */
export async function codReady(): Promise<boolean> {
  const target = adminSupabase();
  if (!target) return true; // local development without Supabase: orders are kept in memory
  if (ready) return true;
  if (Date.now() - checkedAt < RETRY_MS) return false;
  try {
    await restGet(target, 'orders?select=payment_method&limit=1');
    ready = true;
  } catch (error) {
    checkedAt = Date.now();
    if (!String(error).includes('42703')) console.error('[orders] Could not check for cash on delivery:', error); // 42703: no such column
  }
  return ready;
}

/** Whether the checkout offers cash on delivery in this region. */
export async function codOffered(region: RegionCode): Promise<boolean> {
  return COD_REGIONS.includes(region) && (await codReady());
}
