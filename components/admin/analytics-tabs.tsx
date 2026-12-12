'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { BarChart3, Package, Shirt } from 'lucide-react';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/admin/analytics', label: 'Sales', icon: BarChart3 },
  { href: '/admin/analytics/products', label: 'Products', icon: Shirt },
  { href: '/admin/analytics/stock', label: 'Stock', icon: Package },
];

/** Tabs for the Analytics pages, styled like shadcn Tabs. Each tab is its own link; Sales and Products share their filters. */
export function AnalyticsTabs() {
  const path = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  return (
    <nav aria-label="Analytics" className="inline-flex h-10 items-center rounded-lg bg-muted p-1 text-muted-foreground">
      {TABS.map(({ href, label, icon: Icon }) => {
        const current = path === href;
        const keep = href !== '/admin/analytics/stock' && query ? `?${query}` : '';
        return (
          <Link
            key={href}
            href={`${href}${keep}`}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'inline-flex h-8 items-center gap-2 rounded-md px-3.5 text-sm font-medium no-underline transition-colors',
              current ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
