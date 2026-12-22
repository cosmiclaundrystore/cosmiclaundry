import { getCustomer } from '@/lib/account/session';
import { COLORS, SIZES } from '@/lib/checkout/shared';
import { adminSupabase, restDelete, restGet, restInsert, restPatch } from '@/lib/supabase/rest';

// The signed-in customer's saved basket, for reminder emails. Nothing is kept until they tick the box in the
// basket, and only for their own confirmed email address.
export const dynamic = 'force-dynamic';

type Item = { id: string; color: string; size: string; quantity: number };
type Row = { items: Item[]; remind: boolean };

function cleanItems(value: unknown): Item[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).flatMap((raw) => {
    const i = (raw ?? {}) as Record<string, unknown>;
    const quantity = Math.floor(Number(i.quantity));
    const ok = typeof i.id === 'string' && /^[a-z0-9-]{1,80}$/.test(i.id) && typeof i.color === 'string' && Object.hasOwn(COLORS, i.color)
      && typeof i.size === 'string' && (SIZES as readonly string[]).includes(i.size) && quantity >= 1 && quantity <= 99;
    return ok ? [{ id: i.id as string, color: i.color as string, size: i.size as string, quantity }] : [];
  });
}

async function context() {
  const customer = await getCustomer();
  const target = adminSupabase();
  if (!customer?.emailConfirmed || !customer.email || !target) return null;
  try {
    const [row] = await restGet<Row>(target, `saved_baskets?select=items,remind&user_id=eq.${customer.id}`);
    return { customer, target, row };
  } catch (error) {
    if (/PGRST205|42P01/.test(String(error))) return null; // the migration isn't applied yet: no reminders offered
    throw error;
  }
}

export async function GET() {
  const c = await context();
  return Response.json(c ? { available: true, remind: c.row?.remind ?? false, items: c.row?.items ?? [] } : { available: false });
}

export async function PUT(request: Request) {
  const c = await context();
  if (!c) return Response.json({ available: false }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { items?: unknown; remind?: unknown } | null;
  if (!body) return Response.json({ error: 'bad_request' }, { status: 400 });
  const remind = typeof body.remind === 'boolean' ? body.remind : (c.row?.remind ?? false);
  if (!c.row && !remind) return Response.json({ available: true, remind });
  // Ticking the box again undoes an earlier unsubscribe.
  if (body.remind === true && !c.row?.remind) await restDelete(c.target, `email_optouts?email=eq.${encodeURIComponent(c.customer.email)}`);

  const items = remind ? cleanItems(body.items) : [];
  // The reminder clock restarts only when the basket really changes, or reminders are switched on.
  const key = (list: Item[]) => list.map((i) => `${i.id}|${i.color}|${i.size}|${i.quantity}`).sort().join();
  const changed = !c.row || c.row.remind !== remind || key(c.row.items) !== key(items);
  const values = { email: c.customer.email, items, remind, ...(changed ? { updated_at: new Date().toISOString() } : {}) };
  if (c.row) await restPatch(c.target, `saved_baskets?user_id=eq.${c.customer.id}`, values);
  else await restInsert(c.target, 'saved_baskets', { user_id: c.customer.id, ...values });
  return Response.json({ available: true, remind });
}
