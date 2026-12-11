import 'server-only';
import { randomBytes } from 'node:crypto';
import { MOCK_ONEPAY, onepayMode } from './config';

// State for the fake OnePay gateway (ONEPAY_MODE=mock). Local development only.

export type MockTransaction = {
  id: string;
  body: Record<string, unknown>;
  outcome: 'open' | 'paid' | 'declined' | 'cancelled';
  paidOn: string | null;
  refundId?: number;
};

export function mockTransactions(): Map<string, MockTransaction> {
  const g = globalThis as typeof globalThis & { __cosmicMockOnepay?: Map<string, MockTransaction> };
  g.__cosmicMockOnepay ??= new Map();
  return g.__cosmicMockOnepay;
}

/** True only when the mock gateway may answer. Everything else gets a 404. */
export function mockEnabled(): boolean {
  try { return onepayMode() === 'mock'; } catch { return false; }
}

export const mockNotFound = () => new Response('Not found', { status: 404 });
export const mockAuthorized = (request: Request) => request.headers.get('authorization') === MOCK_ONEPAY.appToken;
export const newMockId = () => `MOCK${randomBytes(8).toString('hex').toUpperCase()}`;
