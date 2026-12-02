import { MOCK_ONEPAY } from '@/lib/onepay/config';
import { mockAuthorized, mockEnabled, mockNotFound, mockTransactions } from '@/lib/onepay/mock';

// Fake OnePay transaction status endpoint (ONEPAY_MODE=mock only).
export async function POST(request: Request) {
  if (!mockEnabled()) return mockNotFound();
  if (!mockAuthorized(request)) return Response.json({ status: 401, message: 'Invalid authorization' }, { status: 401 });
  const body = (await request.json()) as Record<string, unknown>;
  const tx = body.app_id === MOCK_ONEPAY.appId ? mockTransactions().get(String(body.onepay_transaction_id)) : undefined;
  if (!tx) return Response.json({ status: 400, message: 'Transaction not found' }, { status: 400 });
  return Response.json({
    status: tx.outcome === 'paid',
    ipg_transaction_id: tx.id,
    amount: Number(tx.body.amount),
    currency: tx.body.currency,
    paid_on: tx.paidOn,
  });
}
