import { OrderComplete } from './order-complete';

export const metadata = { title: 'Your order · Cosmic Laundry' };

export default async function CompletePage({ searchParams }: { searchParams: Promise<{ order?: string; t?: string; invoice?: string }> }) {
  const { order, t, invoice } = await searchParams;
  return <OrderComplete orderNumber={typeof order === 'string' ? order : ''} token={typeof t === 'string' ? t : ''} invoice={typeof invoice === 'string' ? invoice : ''} />;
}
