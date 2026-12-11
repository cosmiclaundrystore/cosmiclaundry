import { MOCK_ONEPAY } from '@/lib/onepay/config';
import { onepayHash } from '@/lib/onepay/client';
import { mockAuthorized, mockEnabled, mockNotFound, mockTransactions, newMockId } from '@/lib/onepay/mock';

// Fake OnePay create-payment endpoint (ONEPAY_MODE=mock only). Checks the token and hash like OnePay does.
export async function POST(request: Request) {
  if (!mockEnabled()) return mockNotFound();
  if (!mockAuthorized(request)) return Response.json({ status: 401, message: 'Invalid authorization' }, { status: 401 });
  const body = (await request.json()) as Record<string, unknown>;
  const amount = Number(body.amount).toFixed(2);
  if (body.app_id !== MOCK_ONEPAY.appId) return Response.json({ status: 400, message: 'Invalid app id' }, { status: 400 });
  // Same rule as OnePay itself.
  if (typeof body.reference !== 'string' || body.reference.length < 10) {
    return Response.json({ status: 400, message: 'Invalid request body', error: 'reference: Ensure this field has at least 10 characters.' }, { status: 400 });
  }
  if (body.hash !== onepayHash({ mode: 'mock', ...MOCK_ONEPAY, apiUrl: '' }, String(body.currency), amount)) {
    return Response.json({ status: 401, message: 'Incorrect hash' }, { status: 401 });
  }
  const id = newMockId();
  mockTransactions().set(id, { id, body, outcome: 'open', paidOn: null });
  const origin = new URL(request.url).origin;
  return Response.json({
    status: 200,
    message: 'Successfully generate checkout link',
    data: { ipg_transaction_id: id, amount: { gross_amount: Number(amount), currency: body.currency }, gateway: { redirect_url: `${origin}/mock-onepay/pay/${id}` } },
  });
}
