'use server';

import { redirect } from 'next/navigation';
import { revalidatePath, updateTag } from 'next/cache';
import { authClient, isAdminEmail, requireAdmin } from './auth';
import {
  createLaundry, getLaundry, LaundryExistsError, nextLaundrySortOrder, uniqueId, updateLaundry, type LaundryInput,
  listLaundries, saveLaundryOrder,
  FULFILLMENT_STATUSES, getOrder, getProduct, listCollections, ProductSaveError, REGIONS, saveProduct, setPaymentStatus,
  SEND_STATUSES, STOCK_COLORS, STOCK_SIZES, updateFulfillment, recordRefund, REQUEST_STATUSES, updateServiceRequest, type RequestStatus, INQUIRY_STATUSES, updateInquiry, type InquiryStatus, type FulfillmentStatus, type PaymentStatus, type SaveProductInput,
} from './data';
import { ImageError, uploadTeePhotos } from './images';
import { CHECKOUT_REGIONS } from '@/lib/checkout/shared';
import { slugify } from './slug';
import { onepayConfig } from '@/lib/onepay/config';
import { onepayMessage, OnepayRequestError, refundOnepayTransaction } from '@/lib/onepay/client';
import { requestOrigin } from '@/lib/account/session';
import { notifyFulfillment, notifyOrderCancelled, notifyOrderPaid, notifyOrderRefunded } from '@/lib/email/notify';
import { recheckOrderPayment } from '@/lib/onepay/recheck';

export type FormState = { ok?: string; error?: string; fieldErrors?: Record<string, string> } | null;

const text = (fd: FormData, key: string, max = 2000) => String(fd.get(key) ?? '').trim().slice(0, max);

// ---------- Sign in / out ----------

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = text(fd, 'email', 200).toLowerCase();
  const password = String(fd.get('password') ?? '');
  if (!email || !password) return { error: 'Enter your email and password.' };
  const supabase = await authClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: 'That email and password don’t match an account.' };
  if (!(await isAdminEmail(data.user.email))) {
    await supabase.auth.signOut();
    return { error: 'This account isn’t on the admin list.' };
  }
  redirect('/admin');
}

export async function signOut(): Promise<void> {
  const supabase = await authClient();
  await supabase.auth.signOut();
  redirect('/admin/login');
}

// ---------- Orders ----------

/** Payment status changes the admin may make, and which statuses each one may start from. */
const PAYMENT_CHANGES: Record<string, { to: PaymentStatus; from: PaymentStatus[]; done: string }> = {
  'mark-paid': { to: 'paid', from: ['pending', 'failed'], done: 'Marked as paid. Stock was updated.' },
  cancel: { to: 'cancelled', from: ['pending', 'failed'], done: 'Checkout closed. It now shows as Abandoned.' },
  // Cash on delivery.
  'cash-collected': { to: 'paid', from: ['confirmed'], done: 'Cash recorded. This order now counts as a sale.' },
  'cancel-cash': { to: 'cancelled', from: ['confirmed'], done: 'Order cancelled. The customer was emailed.' },
};

export async function changePaymentStatus(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const number = text(fd, 'number', 40);
  const change = PAYMENT_CHANGES[text(fd, 'change', 20)];
  if (!change) return { error: 'Unknown change.' };
  if (change === PAYMENT_CHANGES['cash-collected']) {
    const order = await getOrder(number);
    if (!order || !['shipped', 'delivered'].includes(order.fulfillment_status)) return { error: 'Dispatch the order before recording its cash.' };
  }
  const ok = await setPaymentStatus(number, change.to, change.from);
  revalidatePath(`/admin/orders/${number}`);
  // A cash order was confirmed by email when it was placed, so recording its cash sends nothing.
  if (ok && change === PAYMENT_CHANGES['mark-paid']) notifyOrderPaid(number);
  if (ok && change === PAYMENT_CHANGES['cancel-cash']) notifyOrderCancelled(number);
  return ok ? { ok: change.done } : { error: 'The order changed in the meantime. Reload and try again.' };
}

/** "Check with OnePay": asks OnePay whether this unpaid order was paid after all, and marks it paid if so. */
export async function checkWithOnepay(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const number = text(fd, 'number', 40);
  try {
    const result = await recheckOrderPayment(await requestOrigin(), number);
    revalidatePath(`/admin/orders/${number}`);
    if (result.paid.length) return { ok: 'OnePay says this order was paid. It’s now marked paid and the order email was sent.' };
    if (!result.checked) return { error: 'There’s no OnePay payment to check on this order (the customer never reached OnePay).' };
    return { ok: 'OnePay says this order hasn’t been paid.' };
  } catch (error) {
    console.error('[admin] Check with OnePay failed:', error);
    return { error: 'Couldn’t reach OnePay. Try again in a minute.' };
  }
}

/**
 * Refunds an order's payment through OnePay's refund API, or records a refund that was made another way.
 * - A cancelled order that was paid keeps its status; the refund is recorded beside it.
 * - A paid order that is refunded becomes 'refunded'.
 * OnePay returns the money to the original card or wallet; our record is made only once OnePay accepts the request.
 */
export async function refundOrder(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const number = text(fd, 'number', 40);
  const manual = text(fd, 'method', 10) === 'manual';
  const order = await getOrder(number);
  if (!order) return { error: 'Order not found.' };
  if (order.refunded_at) return { error: 'This order has already been refunded.' };
  const cancelledAfterPaying = order.status === 'cancelled' && !!order.paid_at;
  if (!cancelledAfterPaying && !['paid', 'fulfilled'].includes(order.status)) return { error: 'Only paid orders can be refunded.' };
  const to = cancelledAfterPaying ? undefined : 'refunded';
  const from: PaymentStatus[] = [order.status];

  let refundId: string | null = null;
  let done = 'Marked as refunded.';
  if (!manual) {
    const paid = order.payment_attempts.find((a) => a.status === 'paid' && a.payable_transaction_id);
    if (!paid?.payable_transaction_id) {
      return { error: 'There is no OnePay payment on this order (it may have been marked paid by hand). Refund it another way, then use “I refunded it another way”.' };
    }
    try {
      const refund = await refundOnepayTransaction(onepayConfig(await requestOrigin()), {
        transactionId: paid.payable_transaction_id,
        reason: cancelledAfterPaying ? 'REQUESTED_BY_CUSTOMER' : 'OTHER',
        note: `Order ${order.number}`,
      });
      refundId = refund.refundId || null;
      done = 'Refund started with OnePay. The money returns to the customer’s card or wallet in about 3 to 5 working days (up to 10).';
    } catch (error) {
      const detail = error instanceof OnepayRequestError ? onepayMessage(error.body) : '';
      console.error('[onepay] Refund failed', number, error);
      return {
        error: `OnePay would not refund this order${detail ? `: ${detail}` : ''}. ` +
          'OnePay can only refund live, paid transactions through its API (not sandbox ones). You can refund it in the OnePay portal and then use “I refunded it another way”.',
      };
    }
  }
  const ok = await recordRefund(number, from, refundId, to);
  revalidatePath(`/admin/orders/${number}`);
  revalidatePath('/admin/orders');
  // OnePay accepted the refund but our record failed: say so, so nobody refunds twice (OnePay would refuse a second one anyway).
  if (!ok) return { error: 'The order changed in the meantime. Reload the page and check before trying again.' };
  notifyOrderRefunded(number);
  return { ok: done };
}

export async function saveFulfillment(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const number = text(fd, 'number', 40);
  const order = await getOrder(number);
  if (!order) return { error: 'Order not found.' };
  if (!SEND_STATUSES.includes(order.status)) return { error: 'Only paid or cash on delivery orders can be packed or dispatched.' };

  // The step buttons send the step to move to; "Save details" sends none and keeps the current step.
  const requested = text(fd, 'fulfillment_status', 20);
  const current = order.fulfillment_status;
  const status = (requested || current) as FulfillmentStatus;
  if (!FULFILLMENT_STATUSES.includes(status)) return { error: 'Pick a delivery step.' };
  const from = FULFILLMENT_STATUSES.indexOf(current);
  const to = FULFILLMENT_STATUSES.indexOf(status);
  if (to > from + 1) return { error: 'Do the steps in order: Order placed, Packing, Dispatched, Delivered.' };
  if (current === 'delivered' && to < from) return { error: 'A delivered order can’t be moved back: the customer has already earned credits for it.' };

  const tracking = text(fd, 'tracking_number', 80) || null;
  const courier = text(fd, 'courier', 60) || null;
  if (status === 'shipped' && !tracking) {
    return { fieldErrors: { tracking_number: 'Paste the tracking number to dispatch the order.' } };
  }
  const ok = await updateFulfillment(
    number,
    { fulfillment_status: status, courier, tracking_number: tracking, admin_note: text(fd, 'admin_note', 1000) || null },
    current === 'shipped' || current === 'delivered',
  );
  revalidatePath(`/admin/orders/${number}`);
  revalidatePath('/admin/orders');
  if (!ok) return { error: 'Order not found.' };
  if (current !== status && (status === 'shipped' || status === 'delivered')) notifyFulfillment(number, status);
  return { ok: requested && requested !== current ? `Moved to ${STEP_LABELS[status]}.` : 'Saved.' };
}

const STEP_LABELS: Record<FulfillmentStatus, string> = { unfulfilled: 'Order placed', packed: 'Packing', shipped: 'Dispatched', delivered: 'Delivered' };

// ---------- Service requests ----------

export async function saveServiceRequest(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = text(fd, 'id', 40);
  const status = text(fd, 'status', 20) as RequestStatus;
  if (!REQUEST_STATUSES.includes(status)) return { error: 'Pick a status.' };
  const ok = await updateServiceRequest(id, { status, admin_note: text(fd, 'admin_note', 1000) || null });
  revalidatePath('/admin/messages');
  return ok ? { ok: 'Saved.' } : { error: 'Request not found.' };
}

// ---------- Inquiries ----------

export async function saveInquiry(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const id = text(fd, 'id', 40);
  const status = text(fd, 'status', 20) as InquiryStatus;
  if (!INQUIRY_STATUSES.includes(status)) return { error: 'Pick a status.' };
  const ok = await updateInquiry(id, { status, admin_note: text(fd, 'admin_note', 1000) || null });
  revalidatePath('/admin/messages');
  return ok ? { ok: 'Saved.' } : { error: 'Message not found.' };
}

// ---------- Products ----------

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function parseMoney(raw: string): number | null | 'invalid' {
  const cleaned = raw.replace(/[,\s]/g, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return 'invalid';
  const minor = Math.round(Number(cleaned) * 100);
  return minor > 0 && minor < 100_000_000 ? minor : 'invalid';
}

export async function saveProductForm(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const isNew = fd.get('is_new') === '1';
  const errors: Record<string, string> = {};

  const name = text(fd, 'name', 120);
  if (!name) errors.name = 'Give the tee a name.';
  // New tees get their web id from the name; existing ones keep theirs.
  const id = isNew ? (name ? await uniqueId('products', slugify(name)) : '') : text(fd, 'id', 80);
  if (!isNew && !ID.test(id)) return { error: 'This tee no longer exists.' };
  const collectionId = text(fd, 'collection_id', 80);
  const collections = await listCollections();
  if (!collections.some((c) => c.id === collectionId)) errors.collection_id = 'Pick a Laundry.';
  const defaultColor = text(fd, 'default_color', 10);
  if (defaultColor !== 'black' && defaultColor !== 'white') errors.default_color = 'Pick black or white.';
  const sortOrder = Number(text(fd, 'sort_order', 10) || '0');
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000) errors.sort_order = 'Use a whole number.';

  const prices: SaveProductInput['prices'] = {};
  // Only the regions that are switched on are in the form; the others' saved prices are left as they are.
  for (const { code } of REGIONS.filter((r) => CHECKOUT_REGIONS.includes(r.code))) {
    const value = parseMoney(text(fd, `price_${code}`, 20));
    if (value === 'invalid') errors[`price_${code}`] = 'Use a number like 3500 or 29.99.';
    else prices[code] = value;
  }
  if (prices.LK == null) errors.price_LK = 'Sri Lanka needs a price (the shop shows LKR).';

  // Every colour and size is offered. Stock is counted on plain tees (blank_stock), not per design, so these stay untracked.
  const stock: SaveProductInput['stock'] = {};
  for (const color of STOCK_COLORS) stock[color] = Object.fromEntries(STOCK_SIZES.map((size) => [size, null]));

  const black = fd.get('photo_black');
  const white = fd.get('photo_white');
  const hasBlack = black instanceof File && black.size > 0;
  const hasWhite = white instanceof File && white.size > 0;
  if (hasBlack !== hasWhite) errors.photos = 'Upload both photos (black and white) together.';
  if (isNew && !hasBlack) errors.photos = 'A new tee needs both photos.';

  if (!isNew && !(await getProduct(id))) return { error: 'This tee no longer exists.' };
  if (Object.keys(errors).length) return { error: 'Check the highlighted fields.', fieldErrors: errors };

  let imageBase: string | undefined;
  if (hasBlack && hasWhite) {
    try {
      imageBase = await uploadTeePhotos(id, { black: black as File, white: white as File });
    } catch (error) {
      if (error instanceof ImageError) return { error: error.message, fieldErrors: { photos: error.message } };
      throw error;
    }
  }

  try {
    await saveProduct({
      id, is_new: isNew, collection_id: collectionId, name, description: text(fd, 'description', 1000),
      default_color: defaultColor as 'black' | 'white', sort_order: sortOrder, is_active: fd.get('is_active') === 'on',
      is_seasonal: fd.get('is_seasonal') === 'on',
      is_fast_selling: fd.get('is_fast_selling') === 'on',
      ...(imageBase ? { image_base: imageBase } : {}), prices, stock,
    });
  } catch (error) {
    if (error instanceof ProductSaveError && error.reason === 'product_exists') {
      return { error: 'Another tee was just saved with the same name. Save again.' };
    }
    throw error;
  }

  // The storefront picks this up on the next request instead of within a minute.
  updateTag('catalog');
  revalidatePath('/catalog.js');
  for (const region of ['LK', 'UK', 'US']) revalidatePath(`/catalog/${region}`);
  revalidatePath('/admin/products');
  if (isNew) redirect(`/admin/products/${id}?saved=1`);
  revalidatePath(`/admin/products/${id}`);
  return { ok: imageBase ? 'Saved, with the new photos. Live on the shop now.' : 'Saved. Live on the shop now.' };
}

// ---------- Laundries ----------

function refreshLaundries() {
  updateTag('catalog');
  revalidatePath('/catalog.js');
  for (const region of ['LK', 'UK', 'US']) revalidatePath(`/catalog/${region}`);
  revalidatePath('/admin/laundries');
  revalidatePath('/admin/products');
}

export async function saveLaundryOrderForm(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const ids = fd.getAll('id').map(String);
  const current = new Set((await listLaundries()).map((l) => l.id));
  if (ids.length !== current.size || new Set(ids).size !== ids.length || !ids.every((id) => current.has(id))) {
    return { error: 'The list of Laundries has changed. Reload the page and reorder again.' };
  }
  await saveLaundryOrder(ids);
  refreshLaundries();
  return { ok: 'Order saved. Live on the shop now.' };
}

export async function saveLaundryForm(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const isNew = fd.get('is_new') === '1';
  const errors: Record<string, string> = {};

  const name = text(fd, 'name', 80);
  if (!name) errors.name = 'Give the Laundry a name, like "One Piece Laundry".';
  // New Laundries get their web id from the name; existing ones keep theirs.
  const id = isNew ? (name ? await uniqueId('collections', slugify(name, { dropLaundry: true })) : '') : text(fd, 'id', 80);
  if (!isNew && !ID.test(id)) return { error: 'This Laundry no longer exists.' };
  const shortName = text(fd, 'short_name', 40);
  if (!shortName) errors.short_name = 'A short name for menus and filters, like "One Piece".';
  const existing = isNew ? null : await getLaundry(id);
  if (!isNew && !existing) return { error: 'This Laundry no longer exists.' };
  const featured = text(fd, 'featured_product_id', 80) || null;
  if (featured && !existing?.products.some((p) => p.id === featured)) errors.featured_product_id = 'Pick a tee from this Laundry.';

  if (Object.keys(errors).length) return { error: 'Check the highlighted fields.', fieldErrors: errors };

  const input: LaundryInput = {
    name,
    short_name: shortName,
    tagline: text(fd, 'tagline', 120),
    description: text(fd, 'description', 1000),
    featured_product_id: featured,
    // The position is set by reordering the Laundries list; a new Laundry goes last.
    sort_order: existing?.sort_order ?? (await nextLaundrySortOrder()),
    is_active: fd.get('is_active') === 'on',
    show_on_home: fd.get('show_on_home') === 'on',
  };

  if (isNew) {
    try {
      await createLaundry(id, input);
    } catch (error) {
      if (error instanceof LaundryExistsError) return { error: 'Another Laundry was just saved with the same name. Save again.' };
      throw error;
    }
  } else if (!(await updateLaundry(id, input))) {
    return { error: 'This Laundry no longer exists.' };
  }

  refreshLaundries();
  if (isNew) redirect(`/admin/laundries/${id}?saved=1`);
  revalidatePath(`/admin/laundries/${id}`);
  return { ok: 'Saved. Live on the shop now.' };
}
