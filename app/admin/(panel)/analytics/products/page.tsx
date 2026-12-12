import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin/auth';
import { listCollections } from '@/lib/admin/data';
import { parseFilters, productsData } from '@/lib/admin/analytics';
import { CHECKOUT_REGIONS, formatMoney } from '@/lib/checkout/shared';
import { AnalyticsFilters } from '@/components/admin/analytics-filters';
import { RankedBars, SizeChart } from '@/components/admin/analytics-charts';
import { Delta, Empty, Panel, pct, StatCard } from '@/components/admin/analytics-parts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export const metadata: Metadata = { title: 'Products · Analytics' };

const TEE_SWATCH: Record<string, string> = { black: 'bg-[#111]', white: 'bg-white border border-[#cfcfcf]' };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const f = parseFilters(await searchParams);
  const [d, laundries] = await Promise.all([productsData(f), listCollections()]);
  const topSize = [...d.bySize].sort((a, b) => b.units - a.units)[0];
  const black = d.byColor.find((x) => x.color === 'black')?.units ?? 0;
  const white = d.byColor.find((x) => x.color === 'white')?.units ?? 0;
  const max = Math.max(1, ...d.matrix.flatMap((r) => r.cells.map((c) => c.units)));

  return (
    <>
      <AnalyticsFilters
        range={f.range} fromDate={f.fromDate} toDate={f.toDate} laundry={f.laundry} region={f.region}
        laundries={laundries.filter((l) => l.is_active).map((l) => ({ id: l.id, name: l.name }))} regions={[...CHECKOUT_REGIONS]}
      />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
        <StatCard label="Tees sold" value={d.units} delta={<Delta now={d.units} before={d.prevUnits} />} />
        <StatCard label="Best-selling size" value={topSize?.units ? topSize.size : '—'} sub={topSize?.units ? `${pct(topSize.units, d.units)} of tees` : undefined} />
        <StatCard label="Black vs white" value={d.units ? `${pct(black, d.units)} / ${pct(white, d.units)}` : '—'} sub={d.units ? `${black} black · ${white} white` : undefined} />
        <StatCard label="Custom tees" value={d.units ? pct(d.custom.custom, d.units) : '—'} sub={`${d.custom.custom} custom · ${d.custom.shop} shop designs`} />
      </div>

      {d.units === 0 ? (
        <Panel title="What’s selling"><Empty>No tees sold in this period.</Empty></Panel>
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Panel title="Sizes" description="Tees sold per size, split by tee colour.">
              <SizeChart data={d.bySize} />
            </Panel>

            <Panel title="Size and colour" description="Tees sold for each plain tee. Darker means more. This is what to keep in stock.">
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 text-center tabular-nums">
                  <thead>
                    <tr>
                      <th className="text-left text-xs font-normal text-muted-foreground" />
                      {d.matrix[0].cells.map((c) => <th key={c.size} className="text-xs font-medium text-muted-foreground">{c.size}</th>)}
                      <th className="text-xs font-medium text-muted-foreground">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.matrix.map((row) => (
                      <tr key={row.color}>
                        <th className="pr-2 text-left text-sm font-normal whitespace-nowrap capitalize">
                          <span className={`mr-2 inline-block size-3 rounded-full align-[-1px] ${TEE_SWATCH[row.color]}`} aria-hidden />{row.color}
                        </th>
                        {row.cells.map((c) => {
                          const t = c.units / max;
                          return (
                            <td key={c.size} className="p-0">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div
                                    className="grid h-12 min-w-11 place-items-center rounded-md text-sm"
                                    style={{ background: c.units ? `rgba(0,0,0,${0.06 + t * 0.84})` : 'var(--muted)', color: t > 0.45 ? '#fff' : 'var(--foreground)' }}
                                  >
                                    {c.units || <span className="text-muted-foreground">0</span>}
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent><span className="capitalize">{row.color}</span> {c.size}: {c.units} sold ({pct(c.units, d.units)})</TooltipContent>
                              </Tooltip>
                            </td>
                          );
                        })}
                        <td className="text-sm font-medium">{row.cells.reduce((n, c) => n + c.units, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                <span>Fewer</span>
                <span className="h-2 w-28 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(0,0,0,.06), rgba(0,0,0,.9))' }} aria-hidden />
                <span>More</span>
                <Link href="/admin/analytics/stock" className="ml-auto text-foreground underline-offset-2 hover:underline">Check plain-tee stock →</Link>
              </div>
            </Panel>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel title="Top tees" description={`Ranked by tees sold. Revenue in ${f.currency}, without delivery.`}>
              <div className="overflow-hidden rounded-md border">
                <Table>
                  <TableHeader className="bg-muted/60">
                    <TableRow>
                      <TableHead className="w-8">#</TableHead>
                      <TableHead>Tee</TableHead>
                      <TableHead className="text-right">Sold</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                      <TableHead className="hidden md:table-cell">Most bought</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.top.map((t, i) => (
                      <TableRow key={`${t.id ?? t.name}`}>
                        <TableCell className="text-muted-foreground tabular-nums">{i + 1}</TableCell>
                        <TableCell className="max-w-[260px]">
                          {t.id ? <Link href={`/admin/products/${t.id}`} className="font-medium no-underline hover:underline">{t.name}</Link> : <span className="font-medium">{t.name}</span>}
                          <div className="truncate text-xs text-muted-foreground">{t.laundry}</div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{t.units}</TableCell>
                        <TableCell className="text-right text-muted-foreground tabular-nums">{pct(t.units, d.units)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(t.revenue, f.currency)}</TableCell>
                        <TableCell className="hidden capitalize md:table-cell">
                          <span className={`mr-1.5 inline-block size-2.5 rounded-full ${TEE_SWATCH[t.topColor] ?? ''}`} aria-hidden />{t.topColor} · {t.topSize}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Panel>

            <Panel title="Laundries" description="Tees sold per Laundry.">
              <RankedBars data={d.byLaundry.map((l) => ({ name: l.name, value: l.units }))} valueLabel="Tees sold" />
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
