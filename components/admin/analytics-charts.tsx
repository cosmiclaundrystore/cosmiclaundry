'use client';

import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatMoney, type Currency } from '@/lib/checkout/shared';

// Charts for the Analytics pages. Black is the brand ink; white tees are drawn in mid grey (white would vanish on the card),
// always with a legend and tooltips so the colour is never the only cue. One measure per chart, never two y-axes.

const TEE = { black: '#111111', white: '#a3a3a3' };
const compact = (n: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

type Point = { label: string; date: string; revenue: number; orders: number; units: number };

/** Sales over time. One measure at a time (revenue, orders or tees), picked with the toggle. */
export function SalesOverTime({ data, currency, bucket }: { data: Point[]; currency: Currency; bucket: 'day' | 'week' | 'month' }) {
  const [metric, setMetric] = useState<'revenue' | 'orders' | 'units'>('revenue');
  const label = { revenue: `Revenue (${currency})`, orders: 'Paid orders', units: 'Tees sold' }[metric];
  const config = { [metric]: { label, color: 'var(--chart-1)' } } satisfies ChartConfig;
  const fmt = (v: number) => (metric === 'revenue' ? formatMoney(v, currency) : v.toLocaleString('en-US'));
  const total = data.reduce((n, p) => n + p[metric], 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs text-muted-foreground">{label}, {bucket === 'day' ? 'per day' : bucket === 'week' ? 'per week' : 'per month'}</div>
          <div className="text-xl font-medium tracking-[-0.03em] tabular-nums">{fmt(total)}</div>
        </div>
        <ToggleGroup type="single" variant="outline" size="sm" value={metric} onValueChange={(v) => v && setMetric(v as typeof metric)} aria-label="Measure">
          <ToggleGroupItem value="revenue" className="px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">Revenue</ToggleGroupItem>
          <ToggleGroupItem value="orders" className="px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">Orders</ToggleGroupItem>
          <ToggleGroupItem value="units" className="px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">Tees</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
        <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="fillSales" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={`var(--color-${metric})`} stopOpacity={0.18} />
              <stop offset="95%" stopColor={`var(--color-${metric})`} stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="0" stroke="var(--border)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} />
          <YAxis
            tickLine={false} axisLine={false} width={metric === 'revenue' ? 56 : 32} allowDecimals={false}
            tickFormatter={(v: number) => (metric === 'revenue' ? compact(v / 100) : String(v))}
          />
          <ChartTooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }}
            content={<ChartTooltipContent indicator="line" formatter={(v) => <span className="font-medium tabular-nums">{fmt(Number(v))}</span>} labelFormatter={(l) => (bucket === 'week' ? `Week of ${l}` : l)} />}
          />
          <Area dataKey={metric} type="monotone" stroke={`var(--color-${metric})`} strokeWidth={2} fill="url(#fillSales)" activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--background)' }} />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}

const SIZE_CONFIG = { black: { label: 'Black tees', color: TEE.black }, white: { label: 'White tees', color: TEE.white } } satisfies ChartConfig;

/** Tees sold per size, each bar split into black and white. */
export function SizeChart({ data }: { data: { size: string; black: number; white: number; units: number }[] }) {
  return (
    <ChartContainer config={SIZE_CONFIG} className="aspect-auto h-[260px] w-full">
      <BarChart data={data} margin={{ top: 20, left: 0, right: 4 }} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="size" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={28} allowDecimals={false} />
        <ChartTooltip cursor={{ fill: 'var(--muted)' }} content={<ChartTooltipContent labelFormatter={(l) => `Size ${l}`} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="black" stackId="a" fill="var(--color-black)" stroke="var(--background)" strokeWidth={1} radius={[0, 0, 4, 4]} />
        <Bar dataKey="white" stackId="a" fill="var(--color-white)" stroke="var(--background)" strokeWidth={1} radius={[4, 4, 0, 0]}>
          <LabelList dataKey="units" position="top" offset={6} className="fill-foreground" fontSize={12} formatter={(v: unknown) => (Number(v) ? String(v) : '')} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

/** Ranked horizontal bars, one colour (Laundries, countries, cities). */
export function RankedBars({ data, valueLabel, money }: { data: { name: string; value: number }[]; valueLabel: string; money?: Currency }) {
  const config = { value: { label: valueLabel, color: 'var(--chart-1)' } } satisfies ChartConfig;
  const fmt = (v: number) => (money ? formatMoney(v, money) : v.toLocaleString('en-US'));
  // Label column only as wide as the longest (cut) name, so narrow cards keep room for the bars.
  const labelWidth = Math.min(130, Math.max(48, ...data.map((d) => Math.min(d.name.length, 18) * 7 + 10)));
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(120, data.length * 36 + 16) }}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 48, top: 0, bottom: 0 }} barCategoryGap={8}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={labelWidth} tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)} />
        <ChartTooltip cursor={{ fill: 'var(--muted)' }} content={<ChartTooltipContent hideIndicator formatter={(v) => <span className="tabular-nums">{valueLabel}: <b className="font-medium">{fmt(Number(v))}</b></span>} />} />
        <Bar dataKey="value" fill="var(--color-value)" radius={[0, 4, 4, 0]} barSize={20}>
          <LabelList dataKey="value" position="right" offset={8} className="fill-foreground" fontSize={12} formatter={(v: unknown) => fmt(Number(v))} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
