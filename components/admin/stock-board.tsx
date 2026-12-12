'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { ClipboardList, Copy, Download, Minus, PackagePlus, Plus, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { adjustStock, countStock, receiveStock, saveBlankSettings, untrackBlank, type StockResult } from '@/lib/admin/stock-actions';
import { formatMoney } from '@/lib/checkout/shared';
import { cn } from '@/lib/utils';
import type { BlankRow, Movement } from '@/lib/admin/analytics';

// The Stock tab: plain black and white tees by size. Restock, stock take, adjustments, costs and what to reorder.

const COLORS = ['black', 'white'] as const;
const SWATCH: Record<string, string> = { black: 'bg-[#111]', white: 'bg-white border border-[#cfcfcf]' };
const REASONS: Record<string, string> = {
  restock: 'Restock', count: 'Stock take', sale: 'Sold', cancel: 'Order cancelled', misprint: 'Misprint', damaged: 'Damaged', correction: 'Count correction', other: 'Other',
};
const WHEN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type Grid = Record<string, Record<string, string>>;
const emptyGrid = (sizes: string[]): Grid => Object.fromEntries(COLORS.map((c) => [c, Object.fromEntries(sizes.map((s) => [s, '']))]));
const toNumbers = (g: Grid) => Object.fromEntries(Object.entries(g).map(([c, row]) => [c, Object.fromEntries(Object.entries(row).map(([s, v]) => [s, v.trim() === '' ? null : Number(v)]))]));
const rupees = (minor: number | null) => (minor === null ? '' : String(minor / 100));

function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<StockResult>, done?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(r.message); done?.(); router.refresh(); }
      else toast.error(r.error);
    });
  return { pending, run };
}

function StatusBadge({ row }: { row: BlankRow }) {
  if (row.status === 'untracked') return <Badge variant="outline" className="font-normal text-muted-foreground">Not counted</Badge>;
  if (row.status === 'out') return <Badge className="border-transparent bg-bad-bg text-bad">Out</Badge>;
  if (row.status === 'low') return <Badge className="border-transparent bg-warn-bg text-warn">Low</Badge>;
  return <Badge className="border-transparent bg-good-bg text-good">OK</Badge>;
}

/** A colour × size grid of number inputs (used by Restock, Stock take and Costs). */
function SizeGrid({ sizes, value, onChange, placeholder, step = '1', label }: {
  sizes: string[]; value: Grid; onChange: (g: Grid) => void; placeholder?: (color: string, size: string) => string; step?: string; label: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-x-1.5 border-spacing-y-2">
        <thead>
          <tr>
            <th />
            {sizes.map((s) => <th key={s} className="text-center text-xs font-medium text-muted-foreground">{s}</th>)}
          </tr>
        </thead>
        <tbody>
          {COLORS.map((c) => (
            <tr key={c}>
              <th scope="row" className="pr-1 text-left text-sm font-normal whitespace-nowrap capitalize">
                <span className={cn('mr-2 inline-block size-3 rounded-full align-[-1px]', SWATCH[c])} aria-hidden />{c}
              </th>
              {sizes.map((s) => (
                <td key={s}>
                  <Input
                    type="number" inputMode="numeric" min={0} step={step}
                    aria-label={`${label}: ${c} ${s}`}
                    value={value[c]?.[s] ?? ''}
                    placeholder={placeholder?.(c, s) ?? '0'}
                    onChange={(e) => onChange({ ...value, [c]: { ...value[c], [s]: e.target.value } })}
                    onFocus={(e) => e.target.select()}
                    className="h-11 min-w-14 text-center text-base tabular-nums"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StockBoard({ rows, movements, sizes }: { rows: BlankRow[]; movements: Movement[]; sizes: string[] }) {
  const params = useSearchParams();
  const { pending, run } = useSave();
  const [dialog, setDialog] = useState<null | 'restock' | 'count' | 'costs' | { adjust: BlankRow }>(null);

  const byKey = useMemo(() => new Map(rows.map((r) => [`${r.color}|${r.size}`, r])), [rows]);
  const tracked = rows.filter((r) => r.onHand !== null);
  const available = tracked.reduce((n, r) => n + (r.onHand ?? 0), 0);
  const toPrint = rows.reduce((n, r) => n + r.toPrint, 0);
  const alerts = rows.filter((r) => r.status === 'low' || r.status === 'out');
  const withCost = tracked.filter((r) => r.unitCostMinor !== null);
  const value = withCost.reduce((n, r) => n + (r.onHand! + r.toPrint) * r.unitCostMinor!, 0);

  // ---- Restock ----
  const [restock, setRestock] = useState<Grid>(() => emptyGrid(sizes));
  const [restockCost, setRestockCost] = useState<Record<string, string>>({ black: '', white: '' });
  const [restockNote, setRestockNote] = useState('');
  const restockTotal = Object.values(restock).flatMap((r) => Object.values(r)).reduce((n, v) => n + (Number(v) || 0), 0);
  const openRestock = () => {
    setRestock(emptyGrid(sizes));
    // Start from today's cost when every size of a colour costs the same.
    const cost = (c: string) => {
      const set = new Set(rows.filter((r) => r.color === c).map((r) => r.unitCostMinor));
      return set.size === 1 ? rupees([...set][0]) : '';
    };
    setRestockCost({ black: cost('black'), white: cost('white') });
    setRestockNote('');
    setDialog('restock');
  };

  // ---- Stock take ----
  const [count, setCount] = useState<Grid>(() => emptyGrid(sizes));
  const [countNote, setCountNote] = useState('');

  // ---- Costs & alerts ----
  const [costs, setCosts] = useState<Grid>(() => emptyGrid(sizes));
  const [levels, setLevels] = useState<Grid>(() => emptyGrid(sizes));
  const [fill, setFill] = useState<Record<string, string>>({ black: '', white: '' });
  const openCosts = () => {
    const c = emptyGrid(sizes), l = emptyGrid(sizes);
    for (const r of rows) { c[r.color][r.size] = rupees(r.unitCostMinor); l[r.color][r.size] = String(r.lowLevel); }
    setCosts(c); setLevels(l); setFill({ black: '', white: '' });
    setDialog('costs');
  };
  // The Sales page's "Add plain-tee costs" link opens this dialog straight away.
  const wantsCosts = params.get('costs') === '1';
  useEffect(() => { if (wantsCosts) openCosts(); }, [wantsCosts]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Adjust ----
  const [adjDir, setAdjDir] = useState<'remove' | 'add'>('remove');
  const [adjAmount, setAdjAmount] = useState('1');
  const [adjReason, setAdjReason] = useState('misprint');
  const [adjNote, setAdjNote] = useState('');
  const openAdjust = (row: BlankRow) => { setAdjDir('remove'); setAdjAmount('1'); setAdjReason('misprint'); setAdjNote(''); setDialog({ adjust: row }); };

  // ---- Reorder ----
  const [target, setTarget] = useState('30');
  const days = Math.max(1, Math.min(365, Number(target) || 30));
  // Sizes you don't count and that haven't sold get no suggestion: there's nothing to go on.
  const reorder = rows.map((r) => {
    if (r.onHand === null && r.sold30 === 0) return { ...r, suggest: 0 };
    const need = Math.ceil(r.perDay * days + r.lowLevel);
    return { ...r, suggest: Math.max(0, need - (r.onHand ?? 0)) };
  });
  const toBuy = reorder.filter((r) => r.suggest > 0);
  const reorderText = () => ['Plain tees to order', ...COLORS.flatMap((c) => {
    const list = toBuy.filter((r) => r.color === c);
    return list.length ? [`${c[0].toUpperCase()}${c.slice(1)}: ${list.map((r) => `${r.size} × ${r.suggest}`).join(', ')}`] : [];
  })].join('\n');
  const downloadCsv = () => {
    const csv = ['Colour,Size,Available,Sold last 30 days,Suggested order', ...reorder.map((r) => `${r.color},${r.size},${r.onHand ?? ''},${r.sold30},${r.suggest}`)].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `plain-tee-order-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const adjust = dialog && typeof dialog === 'object' ? dialog.adjust : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button onClick={() => openRestock()}><PackagePlus aria-hidden />Restock</Button>
        <Button variant="outline" onClick={() => { setCount(emptyGrid(sizes)); setCountNote(''); setDialog('count'); }}><ClipboardList aria-hidden />Stock take</Button>
        <Button variant="outline" onClick={openCosts}><Settings2 aria-hidden />Costs and alerts</Button>
        <p className="ml-auto max-w-md text-xs text-muted-foreground">
          A size without a count sells without limit. Once counted, the shop stops selling it at 0.
        </p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
        <Tile label="Plain tees free to sell" value={tracked.length ? available : '—'} sub={tracked.length ? `${tracked.length} of ${rows.length} sizes counted` : 'No sizes counted yet'} />
        <Tile label="Waiting to print" value={toPrint} sub="In paid orders, already taken off stock" />
        <Tile label="Low or out" value={alerts.length} sub={alerts.length ? alerts.map((r) => `${r.color[0].toUpperCase()} ${r.size}`).join(' · ') : 'All good'} tone={alerts.some((r) => r.status === 'out') ? 'bad' : alerts.length ? 'warn' : undefined} />
        <Tile label="Stock value" value={withCost.length ? formatMoney(value, 'LKR') : '—'} sub={withCost.length ? 'At plain-tee cost, incl. tees to print' : <button type="button" className="underline" onClick={openCosts}>Add costs</button>} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {COLORS.map((c) => {
          const list = rows.filter((r) => r.color === c);
          const sum = list.reduce((n, r) => n + (r.onHand ?? 0), 0);
          return (
            <Card key={c} className="gap-3 py-5 shadow-none">
              <CardHeader className="flex flex-row items-center justify-between px-5">
                <div>
                  <CardTitle className="flex items-center gap-2 text-[17px] font-medium tracking-[-0.02em] capitalize">
                    <span className={cn('inline-block size-3.5 rounded-full', SWATCH[c])} aria-hidden />{c} tees
                  </CardTitle>
                  <CardDescription className="text-xs">{list.some((r) => r.onHand !== null) ? `${sum} free to sell` : 'Not counted yet'}</CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={() => openRestock()}><Plus aria-hidden />Add {c}</Button>
              </CardHeader>
              <CardContent className="px-5">
                <div className="overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader className="bg-muted/60">
                      <TableRow>
                        <TableHead>Size</TableHead>
                        <TableHead className="text-right">Free to sell</TableHead>
                        <TableHead className="text-right">To print</TableHead>
                        <TableHead className="hidden text-right sm:table-cell">Sold 30d</TableHead>
                        <TableHead className="text-right">Days left</TableHead>
                        <TableHead className="w-10"><span className="sr-only">Adjust</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {list.map((r) => (
                        <TableRow key={r.size}>
                          <TableCell className="font-medium">{r.size}</TableCell>
                          <TableCell className="text-right">
                            <span className="inline-flex items-center gap-2">
                              <StatusBadge row={r} />
                              <span className="min-w-8 text-base font-medium tabular-nums">{r.onHand ?? '—'}</span>
                            </span>
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground tabular-nums">{r.toPrint || '—'}</TableCell>
                          <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">{r.sold30}</TableCell>
                          <TableCell className={cn('text-right tabular-nums', r.daysLeft !== null && r.daysLeft < 7 && 'text-bad')}>
                            {r.daysLeft === null ? '—' : r.daysLeft > 365 ? '365+' : Math.floor(r.daysLeft)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="icon" variant="ghost" className="size-8" aria-label={`Adjust ${c} ${r.size}`} onClick={() => (r.onHand === null ? openRestock() : openAdjust(r))}>
                              {r.onHand === null ? <Plus aria-hidden /> : <Minus aria-hidden />}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card className="gap-4 py-5 shadow-none">
          <CardHeader className="px-5">
            <CardTitle className="text-[17px] font-medium tracking-[-0.02em]">What to reorder</CardTitle>
            <CardDescription className="text-xs">
              Based on the last 30 days of sales, plus each size’s alert level as a cushion.
              {rows.some((r) => r.onHand === null && r.sold30 > 0) && ' Sizes you haven’t counted are treated as empty.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 px-5">
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="cover" className="text-sm font-normal">Enough for</Label>
              <Input id="cover" type="number" min={1} max={365} value={target} onChange={(e) => setTarget(e.target.value)} className="h-8 w-20 text-center tabular-nums" />
              <span className="text-sm">days</span>
              <div className="ml-auto flex gap-2">
                <Button size="sm" variant="outline" disabled={!toBuy.length} onClick={() => navigator.clipboard.writeText(reorderText()).then(() => toast.success('Copied. Paste it to your supplier.'))}><Copy aria-hidden />Copy</Button>
                <Button size="sm" variant="outline" onClick={downloadCsv}><Download aria-hidden />CSV</Button>
              </div>
            </div>
            {toBuy.length === 0 ? (
              <p className="rounded-md border border-dashed px-4 py-6 text-center text-muted-foreground">Nothing to order for {days} days of sales.</p>
            ) : (
              <div className="grid gap-3">
                {COLORS.map((c) => {
                  const list = toBuy.filter((r) => r.color === c);
                  if (!list.length) return null;
                  return (
                    <div key={c} className="flex flex-wrap items-center gap-2">
                      <span className="w-16 text-sm capitalize"><span className={cn('mr-2 inline-block size-3 rounded-full align-[-1px]', SWATCH[c])} aria-hidden />{c}</span>
                      {list.map((r) => (
                        <span key={r.size} className="inline-flex items-baseline gap-1.5 rounded-md border px-2.5 py-1.5 tabular-nums">
                          <span className="text-xs text-muted-foreground">{r.size}</span><span className="font-medium">{r.suggest}</span>
                        </span>
                      ))}
                      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{list.reduce((n, r) => n + r.suggest, 0)} tees</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="gap-4 py-5 shadow-none">
          <CardHeader className="px-5">
            <CardTitle className="text-[17px] font-medium tracking-[-0.02em]">Stock history</CardTitle>
            <CardDescription className="text-xs">Every change to plain-tee stock, newest first.</CardDescription>
          </CardHeader>
          <CardContent className="px-5">
            {movements.length === 0 ? (
              <p className="rounded-md border border-dashed px-4 py-6 text-center text-muted-foreground">No changes yet. Start with Restock or Stock take.</p>
            ) : (
              <div className="max-h-[360px] overflow-auto rounded-md border">
                <Table>
                  <TableHeader className="sticky top-0 bg-muted">
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Tee</TableHead>
                      <TableHead>What</TableHead>
                      <TableHead className="text-right">Change</TableHead>
                      <TableHead className="text-right">After</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{WHEN.format(new Date(m.created_at))}</TableCell>
                        <TableCell className="whitespace-nowrap capitalize"><span className={cn('mr-1.5 inline-block size-2.5 rounded-full', SWATCH[m.color])} aria-hidden />{m.color} {m.size}</TableCell>
                        <TableCell className="max-w-[220px]">
                          {REASONS[m.reason] ?? m.reason}
                          {m.orders && <a href={`/admin/orders/${m.orders.number}`} className="ml-1 text-muted-foreground underline-offset-2 hover:underline">{m.orders.number}</a>}
                          {(m.note || m.created_by) && <div className="truncate text-xs text-muted-foreground" title={m.note ?? ''}>{[m.note, m.created_by?.split('@')[0]].filter(Boolean).join(' · ')}</div>}
                        </TableCell>
                        <TableCell className={cn('text-right font-medium tabular-nums', m.change > 0 ? 'text-good' : m.change < 0 ? 'text-bad' : 'text-muted-foreground')}>{m.change > 0 ? `+${m.change}` : m.change}</TableCell>
                        <TableCell className="text-right text-muted-foreground tabular-nums">{m.on_hand_after ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Restock */}
      <Dialog open={dialog === 'restock'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-[640px]">
          <form onSubmit={(e) => {
            e.preventDefault();
            run(() => receiveStock({
              counts: toNumbers(restock),
              costRupees: Object.fromEntries(COLORS.map((c) => [c, restockCost[c].trim() === '' ? null : Number(restockCost[c])])),
              note: restockNote,
            }), () => setDialog(null));
          }} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>Restock plain tees</DialogTitle>
              <DialogDescription>Type how many came in for each size. They’re added to what’s there. Leave a box empty to skip it.</DialogDescription>
            </DialogHeader>
            <SizeGrid sizes={sizes} value={restock} onChange={setRestock} label="Received" placeholder={() => '0'} />
            <div className="grid gap-3 sm:grid-cols-2">
              {COLORS.map((c) => (
                <div key={c} className="grid gap-1.5">
                  <Label htmlFor={`cost-${c}`} className="text-xs font-normal text-muted-foreground">Cost of one {c} tee (Rs, optional)</Label>
                  <Input id={`cost-${c}`} type="number" min={0} step="0.01" inputMode="decimal" placeholder="e.g. 850" value={restockCost[c]} onChange={(e) => setRestockCost({ ...restockCost, [c]: e.target.value })} />
                </div>
              ))}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="restock-note" className="text-xs font-normal text-muted-foreground">Note (optional)</Label>
              <Input id="restock-note" maxLength={500} placeholder="Supplier, invoice number…" value={restockNote} onChange={(e) => setRestockNote(e.target.value)} />
            </div>
            <DialogFooter className="items-center sm:justify-between">
              <span className="text-sm text-muted-foreground tabular-nums">{restockTotal ? `${restockTotal} tees to add` : 'Nothing entered yet'}</span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                <Button type="submit" disabled={pending || !restockTotal}>{pending ? 'Saving…' : 'Add to stock'}</Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock take */}
      <Dialog open={dialog === 'count'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-[640px]">
          <form onSubmit={(e) => {
            e.preventDefault();
            run(() => countStock({ counts: toNumbers(count), toPrint: Object.fromEntries(rows.map((r) => [`${r.color}|${r.size}`, r.toPrint])), note: countNote }), () => setDialog(null));
          }} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>Stock take</DialogTitle>
              <DialogDescription>
                Count the plain tees on the shelf and type the numbers. This replaces the stock for each size you fill in.
                {toPrint > 0 && ` Tees for the ${toPrint} paid order item${toPrint === 1 ? '' : 's'} not printed yet are taken off automatically.`}
              </DialogDescription>
            </DialogHeader>
            <SizeGrid
              sizes={sizes} value={count} onChange={setCount} label="Counted"
              placeholder={(c, s) => { const r = byKey.get(`${c}|${s}`); return r?.onHand === null || !r ? '—' : String(r.onHand + r.toPrint); }}
            />
            <p className="-mt-2 text-xs text-muted-foreground">Greyed numbers are what should be on the shelf now.</p>
            <div className="grid gap-1.5">
              <Label htmlFor="count-note" className="text-xs font-normal text-muted-foreground">Note (optional)</Label>
              <Input id="count-note" maxLength={500} placeholder="Monthly count" value={countNote} onChange={(e) => setCountNote(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save counts'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Costs and alerts */}
      <Dialog open={dialog === 'costs'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-[680px]">
          <form onSubmit={(e) => {
            e.preventDefault();
            const lines = COLORS.flatMap((c) => sizes.map((s) => ({
              color: c, size: s,
              costRupees: costs[c][s].trim() === '' ? null : Number(costs[c][s]),
              lowLevel: Number(levels[c][s] || 0),
            })));
            run(() => saveBlankSettings({ lines }), () => setDialog(null));
          }} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>Costs and alerts</DialogTitle>
              <DialogDescription>What one plain tee costs you (in rupees) is used for profit and stock value. Sales keep the cost from the day they were paid.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Cost per plain tee (Rs)</h3>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map((c) => (
                    <div key={c} className="flex items-center gap-1.5">
                      <Input type="number" min={0} step="0.01" aria-label={`Same cost for every ${c} size`} placeholder={`All ${c}`} value={fill[c]} onChange={(e) => setFill({ ...fill, [c]: e.target.value })} className="h-8 w-24" />
                      <Button type="button" size="sm" variant="outline" disabled={fill[c] === ''} onClick={() => setCosts({ ...costs, [c]: Object.fromEntries(sizes.map((s) => [s, fill[c]])) })}>Fill</Button>
                    </div>
                  ))}
                </div>
              </div>
              <SizeGrid sizes={sizes} value={costs} onChange={setCosts} label="Cost" step="0.01" placeholder={() => 'Rs'} />
            </div>
            <div className="grid gap-2">
              <h3 className="text-sm font-medium">Low-stock alert at</h3>
              <SizeGrid sizes={sizes} value={levels} onChange={setLevels} label="Alert level" placeholder={() => '5'} />
              <p className="text-xs text-muted-foreground">A size shows Low (and on the Overview) when this many or fewer are left.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Adjust one size */}
      <Dialog open={!!adjust} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-[440px]">
          {adjust && (
            <form onSubmit={(e) => {
              e.preventDefault();
              const n = Math.abs(Math.trunc(Number(adjAmount) || 0));
              run(() => adjustStock({ color: adjust.color, size: adjust.size, change: adjDir === 'remove' ? -n : n, reason: adjReason, note: adjNote }), () => setDialog(null));
            }} className="grid gap-5">
              <DialogHeader>
                <DialogTitle className="capitalize">{adjust.color} {adjust.size}</DialogTitle>
                <DialogDescription>{adjust.onHand} free to sell. Take some away for a misprint or damage, or fix the count.</DialogDescription>
              </DialogHeader>
              <ToggleGroup type="single" variant="outline" value={adjDir} onValueChange={(v) => { if (!v) return; setAdjDir(v as 'remove' | 'add'); if (v === 'add' && (adjReason === 'misprint' || adjReason === 'damaged')) setAdjReason('correction'); }} className="w-full">
                <ToggleGroupItem value="remove" className="flex-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"><Minus aria-hidden />Take away</ToggleGroupItem>
                <ToggleGroupItem value="add" className="flex-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"><Plus aria-hidden />Add</ToggleGroupItem>
              </ToggleGroup>
              <div className="grid grid-cols-[110px_1fr] gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="adj-n" className="text-xs font-normal text-muted-foreground">How many</Label>
                  <Input id="adj-n" type="number" min={1} max={adjDir === 'remove' ? adjust.onHand ?? undefined : undefined} value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} onFocus={(e) => e.target.select()} className="h-10 text-center text-base tabular-nums" autoFocus />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">Reason</Label>
                  <Select value={adjReason} onValueChange={setAdjReason}>
                    <SelectTrigger className="h-10 w-full" aria-label="Reason"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {adjDir === 'remove' && <SelectItem value="misprint">Misprint</SelectItem>}
                      {adjDir === 'remove' && <SelectItem value="damaged">Damaged</SelectItem>}
                      <SelectItem value="correction">Count correction</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="adj-note" className="text-xs font-normal text-muted-foreground">Note (optional)</Label>
                <Input id="adj-note" maxLength={500} value={adjNote} onChange={(e) => setAdjNote(e.target.value)} />
              </div>
              <DialogFooter className="items-center sm:justify-between">
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => { if (confirm(`Stop counting ${adjust.color} ${adjust.size}? It will sell without limit.`)) run(() => untrackBlank({ color: adjust.color, size: adjust.size }), () => setDialog(null)); }}
                >
                  Stop counting this size
                </button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                  <Button type="submit" disabled={pending || !(Number(adjAmount) > 0)}>{pending ? 'Saving…' : 'Save'}</Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'warn' | 'bad' }) {
  return (
    <Card className={cn('gap-1.5 px-5 py-4 shadow-none', tone === 'bad' && 'border-bad/40', tone === 'warn' && 'border-warn/40')}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('text-[26px] leading-none font-medium tracking-[-0.04em] tabular-nums', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>{value}</div>
      {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}
