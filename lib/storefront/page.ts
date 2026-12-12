import 'server-only';
import { storefrontHtml } from '@/app/(storefront)/storefront-html';
import { loadCatalog } from '@/lib/catalog/load-catalog';
import { MULTI_REGION } from '@/lib/checkout/shared';
import type { CatalogData } from '@/lib/catalog/types';
import {
  BRAND,
  copyAbout,
  copyContact,
  copyHome,
  copyLaundries,
  copyLaundry,
  copyReturns,
  copySimple,
  copyTee,
  esc,
  jsonLdBreadcrumbs,
  jsonLdItemList,
  jsonLdPage,
  jsonLdProduct,
  jsonLdSite,
  jsonLdTag,
  laundryPath,
  productDescription,
  productImage,
  teePath,
} from './seo';

// Pages are the same in every region (prices arrive with /catalog.js), so share previews leave the price out.
// Every shop URL serves the same storefront page (public/app.js draws it). The server fills in the title, description,
// canonical link, share preview and structured data, and a plain-HTML copy of the page inside <main> for crawlers
// that don't run JavaScript (see lib/storefront/seo.ts). app.js replaces that copy as soon as it runs.

export const STOREFRONT_REVALIDATE_SECONDS = 60;

type Json = Record<string, unknown>;
type Meta = {
  title: string;
  description: string;
  path: string;
  image?: string;
  imageAlt?: string;
  /** og:type: 'product' on tee pages. */
  type?: 'website' | 'product';
  /** Page-specific structured data, added after the Organization and WebSite nodes every page carries. */
  jsonLd?: Json[];
  /** Plain-HTML page copy for <main> (seo.ts copy* helpers). */
  body?: string;
};

const clip = (v: string, n = 160) => (v.length > n ? `${v.slice(0, n - 1).trimEnd()}…` : v);

// The address the shop answers on. cosmiclaundry.store redirects (308) to www.cosmiclaundry.store, so canonical,
// sitemap and share links must name www or search engines see every page as a redirect.
const PRIMARY_ORIGIN = 'https://www.cosmiclaundry.store';

/** The shop's public address for canonical and share links. Not read from the request, so pages can be cached. */
export function siteOrigin(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin = (process.env.SITE_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000')).replace(/\/+$/, '');
  return /^https?:\/\/(www\.)?cosmiclaundry\.store$/.test(origin) ? PRIMARY_ORIGIN : origin;
}

const imageFor = (catalog: CatalogData, productId: string | undefined) => {
  const p = catalog.products.find((x) => x.id === productId);
  return p ? productImage(p) : undefined;
};

export function storefrontResponse(meta: Meta, status = 200): Response {
  const origin = siteOrigin();
  const url = origin + meta.path;
  const image = meta.image ? (meta.image.startsWith('http') ? meta.image : origin + meta.image) : `${origin}/og-default.png`;
  const description = clip(meta.description);
  const head = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    status === 200
      ? `<link rel="canonical" href="${esc(url)}">\n  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">`
      : '<meta name="robots" content="noindex">',
    '<link rel="icon" href="/favicon.ico" sizes="32x32">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="alternate" type="text/plain" href="/llms.txt" title="Cosmic Laundry for AI assistants">',
    `<meta property="og:type" content="${meta.type ?? 'website'}">`,
    '<meta property="og:site_name" content="Cosmic Laundry">',
    '<meta property="og:locale" content="en_LK">',
    `<meta property="og:title" content="${esc(meta.title)}">`,
    `<meta property="og:description" content="${esc(clip(meta.description, 200))}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:alt" content="${esc(meta.imageAlt ?? `${BRAND.name} logo`)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(meta.title)}">`,
    `<meta name="twitter:description" content="${esc(clip(meta.description, 200))}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    jsonLdTag([...jsonLdSite(origin), ...(meta.jsonLd ?? [])]),
    // The page copy in <main> is for crawlers without JavaScript; with scripts on it stays hidden until app.js replaces it.
    '<script>document.documentElement.classList.add(\'js\')</script>',
    '<style>.js .crawl-copy{display:none}</style>',
  ].join('\n  ');
  let html = storefrontHtml
    .replace(/<meta name="description"[^>]*>\s*/, '')
    .replace(/<title>[^<]*<\/title>/, head);
  if (meta.body) html = html.replace('<main id="main" tabindex="-1"></main>', `<main id="main" tabindex="-1">${meta.body}</main>`);
  // One region on (see CHECKOUT_REGIONS): region.css hides the LK / UK / US switchers.
  if (!MULTI_REGION) html = html.replace('<html lang="en">', '<html lang="en" data-single-region>');
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

const HOME = { name: 'Home', path: '/' };
const ALL = { name: 'All Laundries', path: '/laundries' };

function shopDescription(catalog: CatalogData) {
  return `Cosmic Laundry: oversized graphic tees in black and white from Sri Lanka. ${catalog.products.length} designs across ${catalog.collections.length} Laundries: anime, gym, meme, art and custom. Island-wide delivery.`;
}

export async function homePage() {
  const catalog = await loadCatalog();
  const origin = siteOrigin();
  const description = shopDescription(catalog);
  return storefrontResponse({
    title: 'Cosmic Laundry | Oversized Graphic Tees in Sri Lanka',
    description,
    path: '/',
    jsonLd: [jsonLdPage(origin, 'WebPage', '/', 'Cosmic Laundry', description)],
    body: copyHome(catalog),
  });
}

export async function laundriesPage() {
  const catalog = await loadCatalog();
  const origin = siteOrigin();
  const description = `Every Cosmic Laundry collection in one place: ${catalog.collections.map((c) => c.short).join(', ')}. Oversized graphic tees in black and white, sizes S–XXL.`;
  return storefrontResponse({
    title: 'All Laundries | Cosmic Laundry',
    description,
    path: '/laundries',
    jsonLd: [
      jsonLdPage(origin, 'CollectionPage', '/laundries', 'All Laundries', description, {
        mainEntity: jsonLdItemList(origin, 'All Cosmic Laundry tees', catalog.products),
      }),
      jsonLdBreadcrumbs(origin, [HOME, ALL]),
    ],
    body: copyLaundries(catalog, 'All Laundries', catalog.collections),
  });
}

export async function laundryPage(id: string) {
  const catalog = await loadCatalog();
  const origin = siteOrigin();
  const series = catalog.collections.filter((x) => x.category?.id === id);
  if (series.length) {
    const category = series[0].category!;
    const path = laundryPath(id);
    const description = `${category.name} oversized graphic tees in black and white: ${series.map((x) => x.short).join(', ')}.`;
    const tees = catalog.products.filter((p) => series.some((s) => s.id === p.collection));
    return storefrontResponse({
      title: `${category.name} Tees | Cosmic Laundry`,
      description,
      path,
      image: imageFor(catalog, series[0].featured),
      jsonLd: [
        jsonLdPage(origin, 'CollectionPage', path, `${category.name} tees`, description, {
          mainEntity: jsonLdItemList(origin, `${category.name} tees`, tees),
        }),
        jsonLdBreadcrumbs(origin, [HOME, ALL, { name: category.name, path }]),
      ],
      body: copyLaundries(catalog, `${category.name} tees`, series),
    });
  }
  const c = catalog.collections.find((x) => x.id === id);
  if (!c) return notFoundPage(`/laundries/${id}`);
  const path = laundryPath(c.id);
  const tees = catalog.products.filter((p) => p.collection === c.id);
  const description = c.description || `${c.name}: ${tees.length} oversized graphic tees in black and white.`;
  const trail = [HOME, ALL, ...(c.category ? [{ name: c.category.name, path: laundryPath(c.category.id) }] : []), { name: c.name, path }];
  return storefrontResponse({
    title: `${c.name} | Oversized Graphic Tees | Cosmic Laundry`,
    description: `${description} Oversized tees in black or white, sizes S–XXL.`,
    path,
    image: imageFor(catalog, c.featured),
    jsonLd: [
      jsonLdPage(origin, 'CollectionPage', path, c.name, description, { mainEntity: jsonLdItemList(origin, c.name, tees) }),
      jsonLdBreadcrumbs(origin, trail),
    ],
    body: copyLaundry(catalog, c),
  });
}

export async function teePage(id: string) {
  const catalog = await loadCatalog();
  const origin = siteOrigin();
  const p = catalog.products.find((x) => x.id === id);
  if (!p) return notFoundPage(`/tees/${id}`);
  const c = catalog.collections.find((x) => x.id === p.collection);
  const path = teePath(p);
  const trail = [
    HOME,
    ALL,
    ...(c?.category ? [{ name: c.category.name, path: laundryPath(c.category.id) }] : []),
    ...(c ? [{ name: c.name, path: laundryPath(c.id) }] : []),
    { name: p.name, path },
  ];
  return storefrontResponse({
    title: `${p.name} | ${c?.short ?? 'Cosmic Laundry'} tee | Cosmic Laundry`,
    description: productDescription(p),
    path,
    image: imageFor(catalog, p.id),
    imageAlt: `${p.name} oversized graphic tee by Cosmic Laundry`,
    type: 'product',
    jsonLd: [jsonLdProduct(origin, p, c, catalog.commerce.currency), jsonLdBreadcrumbs(origin, trail)],
    body: copyTee(catalog, p, c),
  });
}

/** The info pages (about, contact, policies): fixed text, drawn by app.js. */
export function infoPage(page: 'about' | 'contact' | 'returns' | 'terms' | 'privacy', meta: { title: string; description: string }) {
  const origin = siteOrigin();
  const path = `/${page}`;
  const type = page === 'about' ? 'AboutPage' : page === 'contact' ? 'ContactPage' : 'WebPage';
  const name = meta.title.replace(/ \| Cosmic Laundry$/, '');
  const body =
    page === 'about' ? copyAbout() : page === 'contact' ? copyContact() : page === 'returns' ? copyReturns() : copySimple(name, meta.description);
  return storefrontResponse({
    ...meta,
    path,
    jsonLd: [jsonLdPage(origin, type, path, name, meta.description), jsonLdBreadcrumbs(origin, [HOME, { name, path }])],
    body,
  });
}

export function notFoundPage(path: string) {
  return storefrontResponse({ title: 'Not found | Cosmic Laundry', description: 'This page could not be found.', path }, 404);
}
