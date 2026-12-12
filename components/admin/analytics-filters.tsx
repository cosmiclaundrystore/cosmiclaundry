'use client';

import { useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const RANGES = [
  ['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom'],
] as const;

type Props = {
  range: string;
  fromDate: string;
  toDate: string;
  laundry: string;
  region: string;
  laundries: { id: string; name: string }[];
  regions: string[];
};

/** One row of filters above the charts: time range, Laundry and (when more than one is on) region. Kept in the URL. */
export function AnalyticsFilters({ range, fromDate, toDate, laundry, region, laundries, regions }: Props) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(range === 'custom');
  const [from, setFrom] = useState(fromDate);
  const [to, setTo] = useState(toDate);

  const go = (changes: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === 'all') q.delete(k);
      else q.set(k, v);
    }
    start(() => router.push(`${path}?${q.toString()}`, { scroll: false }));
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={custom ? 'custom' : range}
        onValueChange={(v) => {
          if (!v) return;
          if (v === 'custom') { setCustom(true); return; }
          setCustom(false);
          go({ range: v, from: null, to: null });
        }}
        aria-label="Time range"
      >
        {RANGES.map(([value, label]) => (
          <ToggleGroupItem key={value} value={value} className="px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {custom && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => { e.preventDefault(); if (from && to) go({ range: 'custom', from, to }); }}
        >
          <Input type="date" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-8 w-[150px]" />
          <span className="text-muted-foreground">to</span>
          <Input type="date" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-8 w-[150px]" />
          <Button type="submit" size="sm">Apply</Button>
        </form>
      )}

      <Select value={laundry} onValueChange={(v) => go({ laundry: v })}>
        <SelectTrigger size="sm" className="w-[190px]" aria-label="Laundry">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Laundries</SelectItem>
          {laundries.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
        </SelectContent>
      </Select>

      {regions.length > 1 && (
        <Select value={region} onValueChange={(v) => go({ region: v })}>
          <SelectTrigger size="sm" className="w-[150px]" aria-label="Region">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All regions</SelectItem>
            {regions.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
      )}

      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
    </div>
  );
}
