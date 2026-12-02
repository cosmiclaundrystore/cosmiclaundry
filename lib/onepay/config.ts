import 'server-only';

// OnePay settings. Docs: https://docs.onepay.lk/api-documentation/payment-api
//
// ONEPAY_MODE:
//   mock - a fake OnePay inside this app (/api/mock-onepay, /mock-onepay). No keys needed. Never in production.
//   live - OnePay itself (api.onepay.lk). Use the sandbox App ID / token / salt from the OnePay portal to test,
//          and the live ones to take real payments.

export type OnepayMode = 'mock' | 'live';

export type OnepayConfig = { mode: OnepayMode; appId: string; appToken: string; hashSalt: string; apiUrl: string };

/** Fixed credentials the mock gateway and the app agree on. They are not secrets. */
export const MOCK_ONEPAY = { appId: 'MOCKAPP01', appToken: 'mock-app-token', hashSalt: 'mock-hash-salt' } as const;

export class OnepayNotConfiguredError extends Error {}

export function onepayMode(): OnepayMode {
  const mode = (process.env.ONEPAY_MODE || (process.env.VERCEL_ENV === 'production' ? '' : 'mock')).toLowerCase();
  if (mode !== 'mock' && mode !== 'live') throw new OnepayNotConfiguredError('Set ONEPAY_MODE to mock or live.');
  if (mode === 'mock' && process.env.VERCEL_ENV === 'production') {
    throw new OnepayNotConfiguredError('ONEPAY_MODE=mock is not allowed in production.');
  }
  return mode;
}

/** `siteUrl` is this site's public origin; the mock gateway runs on it. */
export function onepayConfig(siteUrl: string): OnepayConfig {
  const mode = onepayMode();
  if (mode === 'mock') return { mode, ...MOCK_ONEPAY, apiUrl: `${siteUrl}/api/mock-onepay` };
  const env = (name: string) => {
    const value = process.env[name];
    if (!value) throw new OnepayNotConfiguredError(`${name} is not set (needed for ONEPAY_MODE=live).`);
    return value;
  };
  return {
    mode,
    appId: env('ONEPAY_APP_ID'),
    appToken: env('ONEPAY_APP_TOKEN'),
    hashSalt: env('ONEPAY_HASH_SALT'),
    apiUrl: (process.env.ONEPAY_API_URL || 'https://api.onepay.lk').replace(/\/+$/, ''),
  };
}
