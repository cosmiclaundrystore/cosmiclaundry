'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { requireAdmin } from './auth';
import { db, STOCK_COLORS, STOCK_SIZES } from './data';
import { rpc, SupabaseRpcError } from '@/lib/supabase/rest';

// Plain-tee stock changes from the admin's Stock page. Each call is one transaction in the database.

export type StockResult = { ok: true; message: string } | { ok: false; error: string };

type Color = (typeof STOCK_COLORS)[number];
type Size = (typeof STOCK_SIZES)[number];
const isColor = (c: unknown): c is Color => (STOCK_COLORS as readonly unknown[]).includes(c);
const isSize = (s: unknown): s is Size => (STOCK_SIZES as readonly unknown[]).includes(s);
const whole = (n: unknown, max = 99999) => typeof n === 'number' && Number.isInteger(n) && Math.abs(n) <= max;
/** Rupees typed by the admin (e.g. 850 or 850.50) to LKR minor units. */
const rupeesToMinor = (r: unknown) => (typeof r === 'number' && Number.isFinite(r) && r >= 0 && r <= 1_000_000 ? Math.round(r * 100) : null);
const cleanNote = (n: unknown) => (typeof n === 'string' ? n.trim().slice(0, 500) : '');

async function change(lines: Record<string, unknown>[], note: string): Promise<number> {
  const admin = await requireAdmin();
  const changed = await rpc<number>(await db(), 'admin_change_blank_stock', { p: { by: admin.email, note, lines } });
  revalidatePath('/admin/analytics/stock');
  revalidatePath('/admin');
  // The shop greys out sold-out sizes from the catalog, so show restocks there straight away.
  updateTag('catalog');
  return changed;
}

function failure(error: unknown): StockResult {
  if (error instanceof SupabaseRpcError && error.dbMessage) return { ok: false, error: error.dbMessage };
  console.error('[admin stock]', error);
  return { ok: false, error: 'Could not save. Try again.' };
}

/**
 * A delivery of plain tees: adds to what's there, for one or both colours at once.
 * Optionally records what one tee cost (per colour) for the sizes received.
 */
export async function receiveStock(input: {
  counts: Record<string, Record<string, number | null>>;
  costRupees?: Record<string, number | null>;
  note?: string;
}): Promise<StockResult> {
  const lines: { color: Color; size: Size; reason: 'restock'; add: number; unit_cost_minor?: number }[] = [];
  for (const [color, sizes] of Object.entries(input.counts)) {
    if (!isColor(color)) continue;
    const rawCost = input.costRupees?.[color] ?? null;
    const cost = rawCost === null ? null : rupeesToMinor(rawCost);
    if (rawCost !== null && cost === null) return { ok: false, error: `Cost for ${color} tees should be a number of rupees.` };
    for (const [size, n] of Object.entries(sizes)) {
      if (!isSize(size) || n === null || n === 0) continue;
      if (!whole(n) || n < 0) return { ok: false, error: 'Counts must be whole numbers.' };
      lines.push({ color, size, reason: 'restock', add: n, ...(cost !== null ? { unit_cost_minor: cost } : {}) });
    }
  }
  if (!lines.length) return { ok: false, error: 'Enter how many tees came in for at least one size.' };
  try {
    await change(lines, cleanNote(input.note));
    const total = lines.reduce((n, l) => n + l.add, 0);
    return { ok: true, message: `Added ${total} plain tee${total === 1 ? '' : 's'} to stock.` };
  } catch (e) { return failure(e); }
}

/** A stock take: replaces the count for each size typed in. Tees for paid orders not printed yet are taken off the shelf count. */
export async function countStock(input: { counts: Record<string, Record<string, number | null>>; toPrint: Record<string, number>; note?: string }): Promise<StockResult> {
  const lines: Record<string, unknown>[] = [];
  for (const [color, sizes] of Object.entries(input.counts)) {
    if (!isColor(color)) continue;
    for (const [size, n] of Object.entries(sizes)) {
      if (!isSize(size) || n === null) continue;
      if (!whole(n) || n < 0) return { ok: false, error: 'Counts must be whole numbers.' };
      const reserved = Math.max(0, Math.floor(input.toPrint[`${color}|${size}`] ?? 0));
      lines.push({ color, size, reason: 'count', set: Math.max(0, n - reserved) });
    }
  }
  if (!lines.length) return { ok: false, error: 'Type a count for at least one size.' };
  try {
    const changed = await change(lines, cleanNote(input.note) || 'Stock take');
    return { ok: true, message: changed ? `Updated ${changed} size${changed === 1 ? '' : 's'}.` : 'Counts already matched. Nothing changed.' };
  } catch (e) { return failure(e); }
}

const ADJUST_REASONS = ['misprint', 'damaged', 'correction', 'other'] as const;

/** Takes tees away (misprint, damaged) or fixes a count by a few. */
export async function adjustStock(input: { color: string; size: string; change: number; reason: string; note?: string }): Promise<StockResult> {
  if (!isColor(input.color) || !isSize(input.size)) return { ok: false, error: 'Unknown colour or size.' };
  if (!(ADJUST_REASONS as readonly string[]).includes(input.reason)) return { ok: false, error: 'Pick a reason.' };
  if (!whole(input.change) || input.change === 0) return { ok: false, error: 'Enter a whole number other than 0.' };
  try {
    await change([{ color: input.color, size: input.size, reason: input.reason, add: input.change }], cleanNote(input.note));
    return { ok: true, message: `${input.change > 0 ? 'Added' : 'Removed'} ${Math.abs(input.change)} ${input.color} ${input.size}.` };
  } catch (e) { return failure(e); }
}

/** Cost of one plain tee and the low-stock alert level, per colour and size. A blank cost clears it. */
export async function saveBlankSettings(input: { lines: { color: string; size: string; costRupees: number | null; lowLevel: number }[] }): Promise<StockResult> {
  const lines: Record<string, unknown>[] = [];
  for (const l of input.lines) {
    if (!isColor(l.color) || !isSize(l.size)) continue;
    const cost = l.costRupees === null ? null : rupeesToMinor(l.costRupees);
    if (l.costRupees !== null && cost === null) return { ok: false, error: `Cost for ${l.color} ${l.size} should be a number of rupees.` };
    if (!whole(l.lowLevel, 9999) || l.lowLevel < 0) return { ok: false, error: `Alert level for ${l.color} ${l.size} should be a whole number.` };
    lines.push({ color: l.color, size: l.size, unit_cost_minor: cost, low_level: l.lowLevel });
  }
  try {
    await requireAdmin();
    await rpc<number>(await db(), 'admin_save_blank_settings', { p: { lines } });
    revalidatePath('/admin/analytics', 'layout');
    revalidatePath('/admin');
    return { ok: true, message: 'Costs and alert levels saved.' };
  } catch (e) { return failure(e); }
}

/** Stops counting a size: it sells without limit again. */
export async function untrackBlank(input: { color: string; size: string }): Promise<StockResult> {
  if (!isColor(input.color) || !isSize(input.size)) return { ok: false, error: 'Unknown colour or size.' };
  try {
    const admin = await requireAdmin();
    await rpc<null>(await db(), 'admin_untrack_blank', { p_color: input.color, p_size: input.size, p_by: admin.email });
    updateTag('catalog');
    revalidatePath('/admin/analytics/stock');
    revalidatePath('/admin');
    return { ok: true, message: `${input.color} ${input.size} is no longer counted.` };
  } catch (e) { return failure(e); }
}
