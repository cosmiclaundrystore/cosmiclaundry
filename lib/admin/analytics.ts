import 'server-only';
import { restGet } from '@/lib/supabase/rest';
import { codReady } from '@/lib/orders/cod';
import { MULTI_REGION, REGION_CURRENCY, type Currency, type RegionCode } from '@/lib/checkout/shared';
import { db, listCollections, SALE_STATUSES, SEND_STATUSES, STOCK_COLORS, STOCK_SIZES } from './data';

// Numbers for the admin's Analytics pages (Sales, Products, Stock).
// A sale is an order that was paid and not cancelled or refunded, counted on the day it was paid (Sri Lanka time).
// The store has few orders, so rows are fetched and added up here rather than in SQL.

const enc = encodeURIComponent;
const DAY = 864e5;
/** Sri Lanka is UTC+5:30 all year (no daylight saving), so day boundaries are a fixed offset from UTC. */
const COLOMBO_OFFSET = 5.5 * 36e5;

// ---------- Filters ----------

export const RANGE_KEYS = ['7d', '30d', '90d', 'month', 'year', 'custom'] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export const RANGE_LABELS: Record<RangeKey, string> = {
  '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', month: 'This month', year: 'This year', custom: 'Custom',
};

export type Filters = {
  range: RangeKey;
  /** Inclusive Sri Lanka dates, YYYY-MM-DD. */
  fromDate: string;
  toDate: string;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  region: RegionCode | 'all';
  laundry: string;
  currency: Currency;
};

/** The Sri Lanka calendar date of a moment, YYYY-MM-DD. */
export function colomboDate(d: Date): string {
  return new Date(d.getTime() + COLOMBO_OFFSET).toISOString().slice(0, 10);
}
/** Midnight Sri Lanka time at the start of a YYYY-MM-DD date, as a UTC moment. */
function colomboMidnight(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) - COLOMBO_OFFSET);
}
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const today = colomboDate(new Date());
  let range = (RANGE_KEYS as readonly string[]).includes(one('range') ?? '') ? (one('range') as RangeKey) : '30d';
  let fromDate: string;
  let toDate = today;
  if (range === 'custom' && isDate(one('from')) && isDate(one('to'))) {
    fromDate = one('from')!;
    toDate = one('to')!;
    if (fromDate > toDate) [fromDate, toDate] = [toDate, fromDate];
    if (toDate > today) toDate = today;
  } else {
    if (range === 'custom') range = '30d';
    fromDate = range === 'month' ? `${today.slice(0, 8)}01`
      : range === 'year' ? `${today.slice(0, 5)}01-01`
      : addDays(today, -({ '7d': 7, '30d': 30, '90d': 90 } as Record<string, number>)[range] + 1);
  }
  const from = colomboMidnight(fromDate);
  const to = colomboMidnight(addDays(toDate, 1));
  const length = to.getTime() - from.getTime();
  const regionParam = one('region');
  const region = MULTI_REGION && (regionParam === 'LK' || regionParam === 'UK' || regionParam === 'US') ? regionParam : 'all';
  const laundry = /^[a-z0-9-]{1,60}$/.test(one('laundry') ?? '') ? one('laundry')! : 'all';
  return {
    range, fromDate, toDate, from, to, prevFrom: new Date(from.getTime() - length), prevTo: from, region, laundry,
    currency: region === 'all' ? 'LKR' : REGION_CURRENCY[region],
  };
}

/** Query string for links that keep the current filters. */
export function filterQuery(f: Filters, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  q.set('range', f.range);
  if (f.range === 'custom') { q.set('from', f.fromDate); q.set('to', f.toDate); }
  if (f.region !== 'all') q.set('region', f.region);
  if (f.laundry !== 'all') q.set('laundry', f.laundry);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

// ---------- Rows ----------

type ItemRow = {
  product_id: string | null;
  product_name: string;
  color: string;
  size: string;
  quantity: number;
  line_total_minor: number;
  products: { collection_id: string } | null;
};
type OrderRow = {
  id: string;
  status: string;
  fulfillment_status: string;
  region_code: string;
  currency: Currency;
  shipping_minor: number;
  total_minor: number;
  country_code: string;
  city: string;
  paid_at: string;
  shipped_at: string | null;
  created_at: string;
  order_items: ItemRow[];
};

const isSale = (o: { status: string }) => (SALE_STATUSES as string[]).includes(o.status);

async function paidOrders(since: Date, until: Date, region: Filters['region']): Promise<OrderRow[]> {
  return restGet<OrderRow>(
    await db(),
    `orders?select=id,status,fulfillment_status,region_code,currency,shipping_minor,total_minor,country_code,city,paid_at,shipped_at,created_at,` +
      `order_items(product_id,product_name,color,size,quantity,line_total_minor,products(collection_id))` +
      `&paid_at=gte.${enc(since.toISOString())}&paid_at=lt.${enc(until.toISOString())}` +
      `${region === 'all' ? '' : `&region_code=eq.${region}`}&order=paid_at.asc&limit=20000`,
  );
}

/** The lines of an order that match the Laundry filter (all lines when there is none). */
function linesFor(o: OrderRow, laundry: string): ItemRow[] {
  return laundry === 'all' ? o.order_items : o.order_items.filter((i) => i.products?.collection_id === laundry);
}

/** Money an order brings in under the filters: the whole order total, or only the matching tees when a Laundry is picked. */
function revenueOf(o: OrderRow, laundry: string): number {
  return laundry === 'all' ? o.total_minor : linesFor(o, laundry).reduce((n, i) => n + i.line_total_minor, 0);
}

// ---------- Sales ----------

export type Money = Partial<Record<Currency, number>>;
export type Kpis = { revenue: Money; orders: number; units: number; aov: Money; cancelled: number };

function kpis(orders: OrderRow[], laundry: string): Kpis {
  const revenue: Money = {};
  const counts: Partial<Record<Currency, number>> = {};
  let n = 0;
  let units = 0;
  let cancelled = 0;
  for (const o of orders) {
    const lines = linesFor(o, laundry);
    if (!lines.length) continue;
    if (!isSale(o)) { cancelled += 1; continue; }
    n += 1;
    units += lines.reduce((s, i) => s + i.quantity, 0);
    revenue[o.currency] = (revenue[o.currency] ?? 0) + revenueOf(o, laundry);
    counts[o.currency] = (counts[o.currency] ?? 0) + 1;
  }
  const aov: Money = {};
  for (const c of Object.keys(revenue) as Currency[]) aov[c] = Math.round(revenue[c]! / counts[c]! / 100) * 100; // whole rupees / pounds / dollars
  return { revenue, orders: n, units, aov, cancelled };
}

export type SeriesPoint = { label: string; date: string; revenue: number; orders: number; units: number };

export type SalesData = {
  current: Kpis;
  previous: Kpis;
  series: SeriesPoint[];
  bucket: 'day' | 'week' | 'month';
  checkouts: { started: number; ordered: number };
  funnel: { label: string; value: number }[];
  countries: { name: string; orders: number }[];
  cities: { name: string; orders: number }[];
  dispatch: { avgHours: number | null; shipped: number; waiting: number; oldestWaitingHours: number | null };
  profit: { revenue: number; cost: number; units: number; unitsWithoutCost: number } | null;
  otherCurrencies: Currency[];
};

const COUNTRY = new Intl.DisplayNames(['en'], { type: 'region' });
const DAY_LABEL = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const MONTH_LABEL = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export async function salesData(f: Filters): Promise<SalesData> {
  const target = await db();
  const cod = await codReady();
  const [orders, started, waitingRows, costs] = await Promise.all([
    paidOrders(f.prevFrom, f.to, f.region),
    restGet<{ status: string; paid_at: string | null; payment_method?: string; fulfillment_status: string; order_items: { products: { collection_id: string } | null }[] }>(
      target,
      `orders?select=status,paid_at,${cod ? 'payment_method,' : ''}fulfillment_status,order_items(products(collection_id))&created_at=gte.${enc(f.from.toISOString())}&created_at=lt.${enc(f.to.toISOString())}` +
        `${f.region === 'all' ? '' : `&region_code=eq.${f.region}`}&limit=20000`,
    ),
    restGet<{ paid_at: string | null; created_at: string }>(target, `orders?select=paid_at,created_at&status=in.(${SEND_STATUSES.join(',')})&fulfillment_status=in.(unfulfilled,packed)&order=created_at.asc&limit=1000`),
    saleCosts(f.from, f.to),
  ]);
  // Waiting since it was paid, or since it was placed for cash on delivery.
  const oldestWaiting = waitingRows.length ? Math.min(...waitingRows.map((o) => Date.parse(o.paid_at ?? o.created_at))) : null;
  const inRange = orders.filter((o) => new Date(o.paid_at) >= f.from);
  const before = orders.filter((o) => new Date(o.paid_at) < f.from);
  const current = kpis(inRange, f.laundry);
  const previous = kpis(before, f.laundry);

  // Revenue over time in the main currency, by day (up to ~2 months), week (up to ~6 months) or month.
  const days = Math.round((f.to.getTime() - f.from.getTime()) / DAY);
  const bucket: SalesData['bucket'] = days <= 62 ? 'day' : days <= 190 ? 'week' : 'month';
  const keyOf = (date: string) => {
    if (bucket === 'day') return date;
    if (bucket === 'month') return `${date.slice(0, 7)}-01`;
    const d = new Date(`${date}T00:00:00Z`);
    return addDays(date, -((d.getUTCDay() + 6) % 7)); // Monday of that week
  };
  const points = new Map<string, SeriesPoint>();
  for (let d = keyOf(f.fromDate); d <= f.toDate; d = bucket === 'day' ? addDays(d, 1) : bucket === 'week' ? addDays(d, 7) : `${addDays(`${d.slice(0, 7)}-28`, 7).slice(0, 7)}-01`) {
    const date = new Date(`${d}T00:00:00Z`);
    points.set(d, { date: d, label: bucket === 'month' ? MONTH_LABEL.format(date) : DAY_LABEL.format(date), revenue: 0, orders: 0, units: 0 });
  }
  for (const o of inRange) {
    const lines = linesFor(o, f.laundry);
    if (!isSale(o) || !lines.length) continue;
    const p = points.get(keyOf(colomboDate(new Date(o.paid_at))));
    if (!p) continue;
    p.orders += 1;
    p.units += lines.reduce((s, i) => s + i.quantity, 0);
    if (o.currency === f.currency) p.revenue += revenueOf(o, f.laundry);
  }

  // Checkout funnel for checkouts started in the period.
  const startedRows = f.laundry === 'all' ? started : started.filter((o) => o.order_items.some((i) => i.products?.collection_id === f.laundry));
  // Cash on delivery orders count as ordered from the start, before their cash is collected.
  const orderedRows = startedRows.filter((o) => o.paid_at || o.payment_method === 'cod');
  const keptRows = orderedRows.filter((o) => isSale(o) || o.status === 'confirmed');
  const shippedRows = keptRows.filter((o) => o.fulfillment_status === 'shipped' || o.fulfillment_status === 'delivered');
  const funnel = [
    { label: 'Checkout started', value: startedRows.length },
    { label: 'Ordered (paid or cash on delivery)', value: orderedRows.length },
    { label: 'Kept (not cancelled)', value: keptRows.length },
    { label: 'Dispatched', value: shippedRows.length },
    { label: 'Delivered', value: keptRows.filter((o) => o.fulfillment_status === 'delivered').length },
  ];

  const tally = (pick: (o: OrderRow) => string) => {
    const m = new Map<string, number>();
    for (const o of inRange) if (isSale(o) && linesFor(o, f.laundry).length) m.set(pick(o), (m.get(pick(o)) ?? 0) + 1);
    return [...m].map(([name, orders]) => ({ name, orders })).sort((a, b) => b.orders - a.orders);
  };
  const countryName = (code: string) => { try { return COUNTRY.of(code) ?? code; } catch { return code; } };

  // Dispatch speed: paid to dispatched, for orders dispatched in the period.
  const shippedInRange = inRange.filter((o) => isSale(o) && o.shipped_at);
  const hours = shippedInRange.map((o) => (Date.parse(o.shipped_at!) - Date.parse(o.paid_at)) / 36e5).filter((h) => h >= 0);

  // Profit after the plain-tee cost, for sales in the main currency (the blank cost is in LKR).
  let profit: SalesData['profit'] = null;
  if (f.currency === 'LKR') {
    let revenue = 0, cost = 0, units = 0, unitsWithoutCost = 0;
    for (const o of inRange) {
      if (!isSale(o) || o.currency !== 'LKR') continue;
      const lines = linesFor(o, f.laundry);
      if (!lines.length) continue;
      revenue += f.laundry === 'all' ? o.total_minor - o.shipping_minor : lines.reduce((s, i) => s + i.line_total_minor, 0);
      for (const i of lines) {
        const unit = costs.byOrder.get(`${o.id}|${i.color}|${i.size}`) ?? costs.current.get(`${i.color}|${i.size}`) ?? null;
        units += i.quantity;
        if (unit === null) unitsWithoutCost += i.quantity;
        else cost += unit * i.quantity;
      }
    }
    profit = { revenue, cost, units, unitsWithoutCost };
  }

  return {
    current, previous, series: [...points.values()], bucket,
    checkouts: { started: startedRows.length, ordered: orderedRows.length },
    funnel,
    countries: tally((o) => countryName(o.country_code)).slice(0, 8),
    cities: tally((o) => o.city.trim().replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())).slice(0, 8),
    dispatch: {
      avgHours: hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : null,
      shipped: shippedInRange.length,
      waiting: waitingRows.length,
      oldestWaitingHours: oldestWaiting === null ? null : (Date.now() - oldestWaiting) / 36e5,
    },
    profit,
    otherCurrencies: (Object.keys(current.revenue) as Currency[]).filter((c) => c !== f.currency),
  };
}

/** Plain-tee cost per sale (recorded when the order was paid), plus today's cost for sales recorded before a cost was entered. */
async function saleCosts(from: Date, to: Date) {
  const target = await db();
  const [moves, stock] = await Promise.all([
    restGet<{ order_id: string; color: string; size: string; unit_cost_minor: number | null }>(
      target,
      `blank_stock_movements?select=order_id,color,size,unit_cost_minor&reason=eq.sale&unit_cost_minor=not.is.null` +
        `&created_at=gte.${enc(new Date(from.getTime() - DAY).toISOString())}&created_at=lt.${enc(new Date(to.getTime() + DAY).toISOString())}&limit=20000`,
    ),
    restGet<{ color: string; size: string; unit_cost_minor: number | null }>(target, 'blank_stock?select=color,size,unit_cost_minor'),
  ]);
  const byOrder = new Map(moves.map((m) => [`${m.order_id}|${m.color}|${m.size}`, m.unit_cost_minor!]));
  const current = new Map(stock.filter((s) => s.unit_cost_minor !== null).map((s) => [`${s.color}|${s.size}`, s.unit_cost_minor!]));
  return { byOrder, current };
}

// ---------- Products ----------

export type ProductsData = {
  units: number;
  bySize: { size: string; units: number; black: number; white: number }[];
  byColor: { color: string; units: number }[];
  matrix: { color: string; cells: { size: string; units: number }[] }[];
  top: { id: string | null; name: string; laundry: string; units: number; revenue: number; topSize: string; topColor: string }[];
  byLaundry: { id: string; name: string; units: number; revenue: number }[];
  custom: { custom: number; shop: number };
  prevUnits: number;
};

const SIZE_ORDER = ['S', 'M', 'L', 'XL'];

export async function productsData(f: Filters): Promise<ProductsData> {
  const [orders, collections] = await Promise.all([paidOrders(f.prevFrom, f.to, f.region), listCollections()]);
  const laundryName = new Map(collections.map((c) => [c.id, c.name]));
  const lines: (ItemRow & { currency: Currency })[] = [];
  let prevUnits = 0;
  for (const o of orders) {
    if (!isSale(o)) continue;
    const ls = linesFor(o, f.laundry);
    if (new Date(o.paid_at) < f.from) { prevUnits += ls.reduce((s, i) => s + i.quantity, 0); continue; }
    for (const i of ls) lines.push({ ...i, currency: o.currency });
  }

  const sizes = new Set<string>(STOCK_SIZES);
  for (const i of lines) sizes.add(i.size);
  const sizeList = [...sizes].sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));
  const count = (pred: (i: ItemRow) => boolean) => lines.filter(pred).reduce((s, i) => s + i.quantity, 0);

  type Top = ProductsData['top'][number] & { sizes: Map<string, number>; colors: Map<string, number> };
  const top = new Map<string, Top>();
  const byLaundry = new Map<string, ProductsData['byLaundry'][number]>();
  for (const i of lines) {
    const key = i.product_id ?? i.product_name;
    const t = top.get(key) ?? { id: i.product_id, name: i.product_name, laundry: laundryName.get(i.products?.collection_id ?? '') ?? '—', units: 0, revenue: 0, topSize: '', topColor: '', sizes: new Map(), colors: new Map() };
    t.units += i.quantity;
    if (i.currency === f.currency) t.revenue += i.line_total_minor;
    t.sizes.set(i.size, (t.sizes.get(i.size) ?? 0) + i.quantity);
    t.colors.set(i.color, (t.colors.get(i.color) ?? 0) + i.quantity);
    top.set(key, t);
    const lid = i.products?.collection_id ?? 'unknown';
    const l = byLaundry.get(lid) ?? { id: lid, name: laundryName.get(lid) ?? 'Removed tees', units: 0, revenue: 0 };
    l.units += i.quantity;
    if (i.currency === f.currency) l.revenue += i.line_total_minor;
    byLaundry.set(lid, l);
  }
  const most = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';

  return {
    units: count(() => true),
    prevUnits,
    bySize: sizeList.map((size) => ({
      size,
      units: count((i) => i.size === size),
      black: count((i) => i.size === size && i.color === 'black'),
      white: count((i) => i.size === size && i.color === 'white'),
    })),
    byColor: STOCK_COLORS.map((color) => ({ color, units: count((i) => i.color === color) })),
    matrix: STOCK_COLORS.map((color) => ({ color, cells: sizeList.map((size) => ({ size, units: count((i) => i.color === color && i.size === size) })) })),
    top: [...top.values()].sort((a, b) => b.units - a.units || b.revenue - a.revenue).slice(0, 15)
      .map(({ sizes: s, colors: c, ...t }) => ({ ...t, topSize: most(s), topColor: most(c) })),
    byLaundry: [...byLaundry.values()].sort((a, b) => b.units - a.units),
    custom: { custom: count((i) => i.products?.collection_id === 'custom'), shop: count((i) => i.products?.collection_id !== 'custom') },
  };
}

// ---------- Stock (plain tees) ----------

export type BlankRow = {
  color: string;
  size: string;
  onHand: number | null;
  lowLevel: number;
  unitCostMinor: number | null;
  /** Paid orders not printed yet (fulfilment "Order placed"): their blanks are already taken off onHand. */
  toPrint: number;
  sold30: number;
  perDay: number;
  daysLeft: number | null;
  status: 'untracked' | 'out' | 'low' | 'ok';
};
export type Movement = {
  id: number; color: string; size: string; change: number; reason: string; on_hand_after: number | null;
  unit_cost_minor: number | null; note: string | null; created_by: string | null; created_at: string; orders: { number: string } | null;
};
export type StockData = { rows: BlankRow[]; movements: Movement[] };

export async function stockData(): Promise<StockData> {
  const target = await db();
  const since = new Date(Date.now() - 30 * DAY);
  const [stock, toPrint, sold, movements] = await Promise.all([
    restGet<{ color: string; size: string; on_hand: number | null; low_level: number; unit_cost_minor: number | null }>(
      target, 'blank_stock?select=color,size,on_hand,low_level,unit_cost_minor',
    ),
    restGet<{ order_items: { color: string; size: string; quantity: number }[] }>(
      target, `orders?select=order_items(color,size,quantity)&status=in.(${SEND_STATUSES.join(',')})&fulfillment_status=eq.unfulfilled&limit=5000`,
    ),
    restGet<{ order_items: { color: string; size: string; quantity: number }[] }>(
      target, `orders?select=order_items(color,size,quantity)&status=in.(${SALE_STATUSES.join(',')})&paid_at=gte.${enc(since.toISOString())}&limit=20000`,
    ),
    restGet<Movement>(target, 'blank_stock_movements?select=id,color,size,change,reason,on_hand_after,unit_cost_minor,note,created_by,created_at,orders(number)&order=created_at.desc,id.desc&limit=60'),
  ]);
  const sum = (rows: { order_items: { color: string; size: string; quantity: number }[] }[]) => {
    const m = new Map<string, number>();
    for (const o of rows) for (const i of o.order_items) m.set(`${i.color}|${i.size}`, (m.get(`${i.color}|${i.size}`) ?? 0) + i.quantity);
    return m;
  };
  const printMap = sum(toPrint);
  const soldMap = sum(sold);
  const rows = stock
    .sort((a, b) => STOCK_COLORS.indexOf(a.color as never) - STOCK_COLORS.indexOf(b.color as never) || SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size))
    .map<BlankRow>((s) => {
      const key = `${s.color}|${s.size}`;
      const sold30 = soldMap.get(key) ?? 0;
      const perDay = sold30 / 30;
      const status: BlankRow['status'] = s.on_hand === null ? 'untracked' : s.on_hand === 0 ? 'out' : s.on_hand <= s.low_level ? 'low' : 'ok';
      return {
        color: s.color, size: s.size, onHand: s.on_hand, lowLevel: s.low_level, unitCostMinor: s.unit_cost_minor,
        toPrint: printMap.get(key) ?? 0, sold30, perDay,
        daysLeft: s.on_hand === null || perDay === 0 ? null : s.on_hand / perDay,
        status,
      };
    });
  return { rows, movements };
}
