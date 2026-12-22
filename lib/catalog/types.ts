// The catalog shape the storefront scripts (public/app.js, commerce.js, menu.js) read from window.CosmicCatalog.
// Field names and order match the original public/catalog.js so the storefront renders exactly the same.

export type CatalogCollection = {
  id: string;
  name: string;
  short: string;
  tagline: string;
  description: string;
  featured: string;
  tint: string;
  accent: string;
  theme: string;
  /** Present (false) only for Laundries kept off the home page hero and tee strip. */
  onHome?: false;
  /** Present for Laundries grouped under a category (see categories.ts). */
  category?: { id: string; name: string };
};

export type CatalogProduct = {
  id: string;
  name: string;
  collection: string;
  defaultColor: 'black' | 'white';
  description: string;
  /** Price in major units of the storefront currency (e.g. 3500 LKR), or null for "Price to be confirmed". */
  price: number | null;
  /** Present only for tees whose photos were uploaded in the admin: Storage URL prefix, e.g. ".../product-images/<id>/<version>". */
  imageBase?: string;
  /** Present (true) only for tees ticked Seasonal in the admin: the shop shows a "Seasonal" tag. */
  seasonal?: true;
  /** Present (true) only for tees ticked Fast Selling in the admin: the shop shows a "Fast Selling" tag. */
  fastSelling?: true;
};

export type CatalogData = {
  collections: CatalogCollection[];
  products: CatalogProduct[];
  /** currency and region are the visitor's shopping region (region is absent only in the old static snapshot). */
  commerce: { mode: string; currency: string; checkoutUrl: string | null; region?: 'LK' | 'UK' | 'US'; /** Big-order discount: `percent` off tees + delivery once the tees reach `from` (major units). */ orderDiscount?: { from: number; percent: number } | null; /** Delivery fee in major units, so the basket can show the final amount. null = not known. */ deliveryFee?: number | null };
  featuredLabel: string;
  /** Plain-tee colours and sizes that have run out, as "black|M". The tee popup greys these out. Absent = nothing sold out. */
  soldOut?: string[];
};
