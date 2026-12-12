import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireAdmin } from '@/lib/admin/auth';
import { stockData } from '@/lib/admin/analytics';
import { StockBoard } from '@/components/admin/stock-board';

export const metadata: Metadata = { title: 'Stock · Analytics' };

export default async function StockPage() {
  await requireAdmin();
  const { rows, movements } = await stockData();
  const sizes = [...new Set(rows.map((r) => r.size))];
  return (
    <Suspense>
      <StockBoard rows={rows} movements={movements} sizes={sizes} />
    </Suspense>
  );
}
