import 'server-only';
import { categoryOf } from './categories';
import { catalogSnapshot } from './seed-data';
import type { CatalogCollection, CatalogData, CatalogProduct } from './types';

import { DEFAULT_REGION, ORDER_DISCOUNT, REGION_CURRENCY, type RegionCode } from '@/lib/checkout/shared';

// One catalog per shopping region (LK / UK / US): same tees, prices in that region's currency.
// proxy.ts sends each visitor's /catalog.js to /catalog/<region>.js.
const MINOR_UNITS_PER_MAJOR = 100;
export const CATALOG_REVALIDATE_SECONDS = 60;

/** Orders are placed only through checkout (paid on OnePay). */
function commerceSettings(region: RegionCode, deliveryFeeMinor: number | null): CatalogData['commerce'] {
  const offer = ORDER_DISCOUNT[region];
  return {
    ...catalogSnapshot.commerce,
    mode: 'checkout',
    currency: REGION_CURRENCY[region],
    region,
    checkoutUrl: '/checkout',
    orderDiscount: offer ? { from: offer.fromMinor / MINOR_UNITS_PER_MAJOR, percent: offer.percent } : null,
    deliveryFee: deliveryFeeMinor === null ? null : deliveryFeeMinor / MINOR_UNITS_PER_MAJOR,
  };
}

type CollectionRow = {
  id: string;
  name: string;
  short_name: string;
  tagline: string;
  description: string;
  featured_product_id: string | null;
  tint: string;
  accent: string;
  theme: string;
  show_on_home: boolean;
};

type ProductRow = {
  id: string;
  name: string;
  collection_id: string;
  default_color: 'black' | 'white';
  description: string;
  image_base?: string | null;
  is_seasonal?: boolean;
  is_fast_selling?: boolean;
  product_prices: { amount_minor: number }[];
};

async function fetchRows<T>(url: string, key: string, path: string): Promise<T[]> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: key, accept: 'application/json' },
    next: { revalidate: CATALOG_REVALIDATE_SECONDS, tags: ['catalog'] },
  });
  if (!response.ok) {
    throw new Error(`Supabase catalog request failed (${response.status}) for ${path.split('?')[0]}: ${await response.text()}`);
  }
  return response.json() as Promise<T[]>;
}

const PRODUCT_FIELDS = 'id,name,collection_id,default_color,description';
const productsPath = (fields: string, region: RegionCode) =>
  `products?select=${fields},product_prices(amount_minor)&product_prices.region_code=eq.${region}&order=sort_order.asc,id.asc`;

/** Products with their photo location. Until the admin migration (products.image_base) is applied, reads without it. */
async function fetchProductRows(url: string, key: string, region: RegionCode): Promise<ProductRow[]> {
  const withTags = `${PRODUCT_FIELDS},image_base,is_seasonal`;
  try {
    try {
      return await fetchRows<ProductRow>(url, key, productsPath(`${withTags},is_fast_selling`, region));
    } catch (error) {
      // Until the Fast Selling migration is applied, the shop reads everything else as before.
      if (!/is_fast_selling/.test(String(error))) throw error;
      return await fetchRows<ProductRow>(url, key, productsPath(withTags, region));
    }
  } catch (error) {
    if (!/image_base|is_seasonal/.test(String(error))) throw error;
    return fetchRows<ProductRow>(url, key, productsPath(PRODUCT_FIELDS, region));
  }
}

/** Plain-tee colours and sizes with none left ("black|M"). Untracked sizes (on_hand null) never sell out. */
async function fetchSoldOut(url: string, key: string): Promise<string[]> {
  try {
    const rows = await fetchRows<{ color: string; size: string; on_hand: number | null }>(url, key, 'blank_stock?select=color,size,on_hand&on_hand=eq.0');
    return rows.map((r) => `${r.color}|${r.size}`);
  } catch (error) {
    // Checkout still refuses sold-out sizes, so the shop can open without this.
    console.warn('[catalog] Could not read blank_stock; showing every size as available.', error);
    return [];
  }
}

/** The region's delivery fee in minor units, shown in the basket's total. Checkout reads the fee again itself. */
async function fetchDeliveryFee(url: string, key: string, region: RegionCode): Promise<number | null> {
  try {
    const rows = await fetchRows<{ amount_minor: number }>(url, key, `shipping_rates?select=amount_minor&region_code=eq.${region}`);
    return rows[0]?.amount_minor ?? null;
  } catch (error) {
    console.warn('[catalog] Could not read shipping_rates; the basket shows its total without delivery.', error);
    return null;
  }
}

function withCategory(c: CatalogCollection): CatalogCollection {
  const category = categoryOf(c.id);
  return category ? { ...c, category: { id: category.id, name: category.name } } : c;
}

/** Loads the catalog from Supabase, or the bundled snapshot when Supabase is not configured (local development). */
export async function loadCatalog(region: RegionCode = DEFAULT_REGION): Promise<CatalogData> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    console.warn('[catalog] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set; using the bundled catalog snapshot.');
    // The bundled snapshot only has LKR prices.
    const products = region === 'LK' ? catalogSnapshot.products : catalogSnapshot.products.map((p) => ({ ...p, price: null }));
    return { ...catalogSnapshot, collections: catalogSnapshot.collections.map(withCategory), products, commerce: commerceSettings(region, region === 'LK' ? 50000 : null) };
  }

  const [collectionRows, productRows, soldOut, deliveryFee] = await Promise.all([
    fetchRows<CollectionRow>(
      url,
      key,
      'collections?select=id,name,short_name,tagline,description,featured_product_id,tint,accent,theme,show_on_home&order=sort_order.asc,id.asc',
    ),
    fetchProductRows(url, key, region),
    fetchSoldOut(url, key),
    fetchDeliveryFee(url, key, region),
  ]);

  const collectionIds = new Set(collectionRows.map((c) => c.id));
  const products: CatalogProduct[] = productRows
    .filter((p) => collectionIds.has(p.collection_id))
    .map((p) => ({
      id: p.id,
      name: p.name,
      collection: p.collection_id,
      defaultColor: p.default_color,
      description: p.description,
      price: p.product_prices[0] ? p.product_prices[0].amount_minor / MINOR_UNITS_PER_MAJOR : null,
      ...(p.image_base ? { imageBase: p.image_base } : {}),
      ...(p.is_seasonal ? { seasonal: true as const } : {}),
      ...(p.is_fast_selling ? { fastSelling: true as const } : {}),
    }));

  const collections: CatalogCollection[] = collectionRows.map((c) => ({
    id: c.id,
    name: c.name,
    short: c.short_name,
    tagline: c.tagline,
    description: c.description,
    // The chosen featured tee if it's on the shop, otherwise the Laundry's first tee ('' = no tees yet: "Artwork coming soon").
    featured:
      products.find((p) => p.id === c.featured_product_id && p.collection === c.id)?.id ??
      products.find((p) => p.collection === c.id)?.id ??
      '',
    tint: c.tint,
    accent: c.accent,
    theme: c.theme,
    ...(c.show_on_home ? {} : { onHome: false as const }),
  }));

  return {
    collections: collections.map(withCategory),
    products,
    commerce: commerceSettings(region, deliveryFee),
    featuredLabel: catalogSnapshot.featuredLabel,
    ...(soldOut.length ? { soldOut } : {}),
  };
}
