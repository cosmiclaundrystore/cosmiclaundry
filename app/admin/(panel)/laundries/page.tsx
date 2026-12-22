import type { Metadata } from 'next';
import Link from 'next/link';
import { listLaundries, productImage } from '@/lib/admin/data';
import { categoryOf } from '@/lib/catalog/categories';
import { LaundryOrder } from './laundry-order';

export const metadata: Metadata = { title: 'Laundries' };

export default async function LaundriesPage() {
  const laundries = await listLaundries();
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Laundries</h1>
          <p>{laundries.length} Laundries, in the order of the shop’s buttons and menu. Drag the dots to reorder, then save. Open one to rename it, pick its featured tee or hide it.</p>
        </div>
        <Link className="a-btn" href="/admin/laundries/new">New Laundry</Link>
      </div>
      <LaundryOrder
        rows={laundries.map((l) => {
          const live = l.products.filter((p) => p.is_active);
          const featured = live.find((p) => p.id === l.featured_product_id) ?? live[0];
          return {
            id: l.id, name: l.name, note: l.tagline || l.short_name, thumb: featured ? productImage(featured) : null,
            live: live.length, hidden: l.products.length - live.length, onHome: l.show_on_home, isActive: l.is_active,
            category: categoryOf(l.id)?.name ?? null,
          };
        })}
      />
    </>
  );
}
