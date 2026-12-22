import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Signed links in reminder emails, so nobody can unsubscribe someone else or open another person's basket by guessing.

export type LinkKind = 'order' | 'cart' | 'unsub';

export function sign(kind: LinkKind, id: string): string {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error('CRON_SECRET is not set, so reminder links cannot be signed.');
  return createHmac('sha256', secret).update(`${kind}:${id}`).digest('base64url');
}

export function verify(kind: LinkKind, id: string, signature: string): boolean {
  if (!process.env.CRON_SECRET) return false;
  const a = Buffer.from(sign(kind, id));
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const siteAddress = () => {
  const site = (process.env.SITE_URL || '').replace(/\/+$/, '');
  return !site || /localhost|127\.0\.0\.1/.test(site) ? 'https://cosmiclaundry.store' : site;
};

export const restoreLink = (kind: 'order' | 'cart', id: string) =>
  `${siteAddress()}/basket/restore?${new URLSearchParams({ k: kind, id, s: sign(kind, id) })}`;
export const unsubscribeLink = (email: string) =>
  `${siteAddress()}/unsubscribe?${new URLSearchParams({ e: email, s: sign('unsub', email) })}`;
