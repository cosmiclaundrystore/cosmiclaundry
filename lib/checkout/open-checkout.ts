import 'server-only';
import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';

// Remembers the shopper's open (unpaid) checkout in a cookie, so pressing back on OnePay and paying again reuses it
// instead of saving a second unpaid order. The fingerprint says what was in it (basket, details, reward): the
// checkout is only reused when nothing changed. The cookie holds the order link's secret, so it is httpOnly.

const COOKIE = 'cl_checkout';
const MAX_AGE_SECONDS = 24 * 3600;

export type OpenCheckout = { number: string; token: string; fingerprint: string };

/** A short hash of everything that makes up the checkout. */
export function checkoutFingerprint(input: unknown): string {
  return createHash('sha256').update(JSON.stringify(input), 'utf8').digest('base64url').slice(0, 32);
}

export async function readOpenCheckout(): Promise<OpenCheckout | null> {
  const value = (await cookies()).get(COOKIE)?.value ?? '';
  const [number, token, fingerprint] = value.split('.');
  if (!/^CL-\d+$/.test(number ?? '') || !token || !fingerprint) return null;
  return { number, token, fingerprint };
}

export async function rememberOpenCheckout(checkout: OpenCheckout): Promise<void> {
  (await cookies()).set(COOKIE, `${checkout.number}.${checkout.token}.${checkout.fingerprint}`, {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: MAX_AGE_SECONDS,
  });
}
