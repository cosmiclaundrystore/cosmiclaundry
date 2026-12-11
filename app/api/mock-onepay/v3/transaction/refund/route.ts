import { MOCK_ONEPAY } from '@/lib/onepay/config';
import { mockAuthorized, mockEnabled, mockNotFound, mockTransactions } from '@/lib/onepay/mock';

const REASONS = ['DUPLICATED', 'FRAUDULENT', 'OUT_OF_ORDER', 'REQUESTED_BY_CUSTOMER', 'OTHER'];

// Fake OnePay refund endpoint (ONEPAY_MODE=mock only). Follows https://docs.onepay.lk/api-documentation/refund
export async function POST(request: Request) {
  if (!mockEnabled()) return mockNotFound();
  if (!mockAuthorized(request)) return Response.json({ status: 401, message: 'Please provide request headers' }, { status: 401 });
  const body = (await request.json()) as Record<string, unknown>;
  const fail = (message: string) => Response.json({ status: 400, message }, { status: 400 });
  if (body.app_id !== MOCK_ONEPAY.appId) return fail('Invalid app credentials');
  if (typeof body.refund_reason !== 'string' || !body.refund_reason) return fail('refund_reason: This field is required.');
  if (!REASONS.includes(body.refund_reason)) return fail('refund_reason: Invalid refund reason.');
  if (body.is_partially === true && !body.amount) return fail('amount: Amount is required for a partial refund.');
  const tx = mockTransactions().get(String(body.onepay_transaction_id));
  if (!tx || tx.outcome !== 'paid') return fail('Transaction not found');
  if (tx.refundId) return fail('Refund already requested for this transaction');
  tx.refundId = Math.floor(100000 + Math.random() * 900000);
  return Response.json({
    status: 200,
    message: 'Successfully initiated refund request',
    data: {
      ipg_transaction_id: tx.id,
      refund_id: tx.refundId,
      status: 'refund-initiated',
      is_partially: body.is_partially === true,
      requested_amount: Number(tx.body.amount).toFixed(2),
      refund_reason: body.refund_reason,
    },
  });
}
