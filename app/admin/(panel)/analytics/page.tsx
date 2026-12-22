import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin/auth';
import { listCollections } from '@/lib/admin/data';
import { parseFilters, RANGE_LABELS, salesData, type Money } from '@/lib/admin/analytics';
import { CHECKOUT_REGIONS, formatMoney, type Currency } from '@/lib/checkout/shared';
import { AnalyticsFilters } from '@/components/admin/analytics-filters';
import { RankedBars, SalesOverTime } from '@/components/admin/analytics-charts';
import { Delta, duration, Empty, Panel, pct, StatCard } from '@/components/admin/analytics-parts';

export const metadata: Metadata = { title: 'Sales · Analytics' };

const first = (m: Money, c: Currency) => m[c] ?? 0;

export default async function SalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const f = parseFilters(await searchParams);
  const [d, laundries] = await Promise.all([salesData(f), listCollections()]);
  const c = f.currency;
  const conv = d.checkouts.started ? d.checkouts.ordered / d.checkouts.started : 0;
  const cancelRate = d.current.orders + d.current.cancelled ? d.current.cancelled / (d.current.orders + d.current.cancelled) : 0;
  const prevCancelRate = d.previous.orders + d.previous.cancelled ? d.previous.cancelled / (d.previous.orders + d.previous.cancelled) : 0;
  const funnelTop = d.funnel[0]?.value ?? 0;
  const profit = d.profit;
  const costKnown = profit && profit.units - profit.unitsWithoutCost > 0;

  return (
    <>
      <AnalyticsFilters
        range={f.range} fromDate={f.fromDate} toDate={f.toDate} laundry={f.laundry} region={f.region}
        laundries={laundries.filter((l) => l.is_active).map((l) => ({ id: l.id, name: l.name }))} regions={[...CHECKOUT_REGIONS]}
      />
      <p className="-mt-3 text-xs text-muted-foreground">
        {RANGE_LABELS[f.range]} ({f.fromDate} to {f.toDate}), compared with the {Math.round((f.to.getTime() - f.from.getTime()) / 864e5)} days before.
        {' '}Sales are paid orders that weren’t cancelled.{f.laundry !== 'all' && ' With a Laundry picked, revenue counts only its tees (no delivery).'}
        {d.otherCurrencies.length > 0 && ` Charts are in ${c}; there were also sales in ${d.otherCurrencies.join(', ')}.`}
      </p>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
        <StatCard label="Revenue" value={formatMoney(first(d.current.revenue, c), c)} delta={<Delta now={first(d.current.revenue, c)} before={first(d.previous.revenue, c)} />} />
        <StatCard label="Paid orders" value={d.current.orders} delta={<Delta now={d.current.orders} before={d.previous.orders} />} />
        <StatCard label="Tees sold" value={d.current.units} delta={<Delta now={d.current.units} before={d.previous.units} />} sub={d.current.orders ? `${(d.current.units / d.current.orders).toFixed(1)} per order` : undefined} />
        <StatCard label="Average order" value={formatMoney(first(d.current.aov, c), c)} delta={<Delta now={first(d.current.aov, c)} before={first(d.previous.aov, c)} />} />
        <StatCard label="Checkouts that ordered" value={d.checkouts.started ? pct(d.checkouts.ordered, d.checkouts.started) : '—'} sub={`${d.checkouts.ordered} of ${d.checkouts.started} started`} />
        <StatCard
          label="Cancelled after paying"
          value={d.current.cancelled}
          delta={<Delta now={cancelRate} before={prevCancelRate} invert />}
          sub={d.current.orders + d.current.cancelled ? `${Math.round(cancelRate * 100)}% of paid` : undefined}
          href="/admin/orders?status=cancelled"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel title="Sales over time" description="Paid orders by the day they were paid.">
          {d.current.orders === 0 ? <Empty>No paid orders in this period.</Empty> : <SalesOverTime data={d.series} currency={c} bucket={d.bucket} />}
        </Panel>

        <Panel
          title="Profit after plain-tee cost"
          description={`Tee sales without delivery, minus what the plain tees cost (${c === 'LKR' ? 'LKR orders' : 'only shown in LKR'}). Printing isn’t included.`}
        >
          {!profit ? (
            <Empty>Profit is worked out for LKR sales. Pick All regions or LK.</Empty>
          ) : !costKnown ? (
            <div className="flex flex-col items-start gap-3 rounded-md border border-dashed p-5">
              <p className="text-muted-foreground">Add what one plain tee costs to see profit here. It starts counting from the costs you enter.</p>
              <Link href="/admin/analytics/stock?costs=1" className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground no-underline hover:bg-primary/90">Add plain-tee costs</Link>
            </div>
          ) : (
            <dl className="grid gap-3">
              <div className="flex items-baseline justify-between"><dt className="text-muted-foreground">Tee sales</dt><dd className="tabular-nums">{formatMoney(profit.revenue, 'LKR')}</dd></div>
              <div className="flex items-baseline justify-between"><dt className="text-muted-foreground">Plain-tee cost</dt><dd className="tabular-nums">− {formatMoney(profit.cost, 'LKR')}</dd></div>
              <div className="flex items-baseline justify-between border-t pt-3">
                <dt className="font-medium">Gross profit</dt>
                <dd className="text-xl font-medium tracking-[-0.03em] tabular-nums">{formatMoney(profit.revenue - profit.cost, 'LKR')}</dd>
              </div>
              <div className="flex items-baseline justify-between text-xs text-muted-foreground">
                <dt>Margin</dt><dd className="tabular-nums">{profit.revenue ? `${Math.round(((profit.revenue - profit.cost) / profit.revenue) * 100)}%` : '—'}</dd>
              </div>
              {profit.unitsWithoutCost > 0 && (
                <p className="rounded-md bg-warn-bg px-3 py-2 text-xs text-warn">
                  {profit.unitsWithoutCost} of {profit.units} tees had no cost entered, so profit looks higher than it is.{' '}
                  <Link href="/admin/analytics/stock?costs=1" className="underline">Add costs</Link>
                </p>
              )}
            </dl>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="From checkout to doorstep" description="Checkouts started in this period and how far they got.">
          {funnelTop === 0 ? <Empty>No checkouts started.</Empty> : (
            <ol className="grid gap-3">
              {d.funnel.map((s) => (
                <li key={s.label} className="grid gap-1">
                  <div className="flex justify-between text-sm"><span>{s.label}</span><span className="tabular-nums">{s.value} <span className="text-xs text-muted-foreground">{pct(s.value, funnelTop)}</span></span></div>
                  <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${(s.value / funnelTop) * 100}%` }} /></div>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel title="Where orders go" description="Paid orders by delivery city.">
          {d.cities.length === 0 ? <Empty>No paid orders in this period.</Empty> : <RankedBars data={d.cities.map((x) => ({ name: x.name, value: x.orders }))} valueLabel="Orders" />}
          {d.countries.length > 1 && (
            <p className="mt-3 text-xs text-muted-foreground">Countries: {d.countries.map((x) => `${x.name} ${x.orders}`).join(' · ')}</p>
          )}
        </Panel>

        <Panel title="Dispatch" description="How fast paid orders go out.">
          <dl className="grid gap-4">
            <div>
              <dt className="text-xs text-muted-foreground">Average time from paid to dispatched</dt>
              <dd className="text-[26px] leading-tight font-medium tracking-[-0.04em] tabular-nums">{d.dispatch.avgHours === null ? '—' : duration(d.dispatch.avgHours)}</dd>
              <dd className="text-xs text-muted-foreground">{d.dispatch.shipped} order{d.dispatch.shipped === 1 ? '' : 's'} dispatched from this period</dd>
            </div>
            <Link href="/admin/orders?status=to-ship" className="flex items-center justify-between rounded-md border px-4 py-3 no-underline transition-colors hover:border-foreground">
              <div>
                <div className="text-xs text-muted-foreground">Waiting to ship now</div>
                <div className="text-xl font-medium tabular-nums">{d.dispatch.waiting}</div>
              </div>
              {d.dispatch.oldestWaitingHours !== null && (
                <span className={`rounded-md px-2 py-1 text-xs ${d.dispatch.oldestWaitingHours > 72 ? 'bg-bad-bg text-bad' : 'bg-muted text-muted-foreground'}`}>
                  Oldest {duration(d.dispatch.oldestWaitingHours)}
                </span>
              )}
            </Link>
          </dl>
        </Panel>
      </div>
    </>
  );
}
