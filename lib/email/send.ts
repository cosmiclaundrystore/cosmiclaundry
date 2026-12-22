import 'server-only';
import { after } from 'next/server';
import { adminSupabase, restInsert, SupabaseRpcError } from '@/lib/supabase/rest';

// Sends email through Resend (https://resend.com/docs/api-reference/emails/send-email) with a plain fetch, no SDK.
// Without RESEND_API_KEY nothing is sent: the email is printed to the server log instead (handy locally), and it is
// NOT recorded as sent, so it goes out normally once the key is set.

export const STORE_EMAIL = process.env.STORE_EMAIL || 'cosmiclaundry.store@gmail.com';
const FROM = () => process.env.EMAIL_FROM || 'Cosmic Laundry <orders@cosmiclaundry.store>';

export type Mail = { to: string; subject: string; html: string; text: string; replyTo?: string; headers?: Record<string, string> };

/** Sends one email. Never throws: a failed email must not fail a payment, a refund or a form. Returns true if Resend accepted it. */
export async function sendEmail(mail: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn(`[email] RESEND_API_KEY is not set, so this was NOT sent.\n  To: ${mail.to}\n  Subject: ${mail.subject}\n${mail.text}`);
    return false;
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: FROM(), to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, reply_to: mail.replyTo ?? STORE_EMAIL, ...(mail.headers ? { headers: mail.headers } : {}) }),
      cache: 'no-store',
    });
    if (!response.ok) {
      console.error(`[email] Resend refused "${mail.subject}" to ${mail.to} (${response.status}): ${await response.text()}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`[email] Could not reach Resend for "${mail.subject}" to ${mail.to}:`, error);
    return false;
  }
}

// ---------- Send once ----------

type Claim = { release: () => Promise<void> } | null;

function memoryClaims(): Set<string> {
  const g = globalThis as typeof globalThis & { __cosmicEmails?: Set<string> };
  g.__cosmicEmails ??= new Set();
  return g.__cosmicEmails;
}

/** Takes the (kind, ref) slot. Returns null when that email was already sent (or is being sent right now). */
async function claim(kind: string, ref: string, to: string): Promise<Claim> {
  const target = adminSupabase();
  if (!target) {
    const id = `${kind}:${ref}`;
    const claims = memoryClaims();
    if (claims.has(id)) return null;
    claims.add(id);
    return { release: async () => { claims.delete(id); } };
  }
  try {
    await restInsert(target, 'email_log', { kind, ref, to_email: to });
  } catch (error) {
    if (error instanceof SupabaseRpcError && error.status === 409) return null; // unique (kind, ref): already sent
    throw error;
  }
  return {
    release: async () => {
      await fetch(`${target.url}/rest/v1/email_log?kind=eq.${encodeURIComponent(kind)}&ref=eq.${encodeURIComponent(ref)}`, {
        method: 'DELETE',
        headers: { apikey: target.key, ...(target.key.startsWith('eyJ') ? { authorization: `Bearer ${target.key}` } : {}) },
        cache: 'no-store',
      }).catch(() => {});
    },
  };
}

/**
 * Sends `mail` once per (kind, ref). If the send fails the slot is released, so a later retry (for example the
 * admin's "Resend" button) can try again. True only when this call sent it.
 */
export async function sendOnce(kind: string, ref: string, mail: Mail): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return sendEmail(mail); // logs it; claims nothing
  let slot: Claim;
  try {
    slot = await claim(kind, ref, mail.to);
  } catch (error) {
    console.error(`[email] Could not record ${kind} ${ref}; not sending it:`, error);
    return false;
  }
  if (!slot) return false;
  if (await sendEmail(mail)) return true;
  await slot.release();
  return false;
}

/** Runs `job` after the response has gone out (so email never slows a checkout or admin click), and swallows its errors. */
export function inBackground(job: () => Promise<void>): void {
  const run = () => job().catch((error) => console.error('[email] job failed:', error));
  try { after(run); } catch { void run(); }
}
