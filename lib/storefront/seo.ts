import 'server-only';
import type { CatalogCollection, CatalogData, CatalogProduct } from '@/lib/catalog/types';

// Search and AI-answer data for the storefront pages (lib/storefront/page.ts puts it in each page):
// - jsonLd*: schema.org structured data (Organization, WebSite, Product, ItemList, BreadcrumbList), so Google can show
//   the brand box and tee prices, and answer engines know what Cosmic Laundry is.
// - copy*: a plain-HTML version of the page put inside <main>. public/app.js replaces <main> as soon as it runs, so
//   shoppers never see it (the page also hides it while scripts load); crawlers that don't run JavaScript
//   (GPTBot, ClaudeBot, PerplexityBot, link previews) read it instead of an empty page.
// Everything here repeats what the storefront already shows: no extra claims, nothing only crawlers see.

export const BRAND = {
  name: 'Cosmic Laundry',
  alternateName: ['Cosmic Laundry Co', 'cosmiclaundry.co', 'Cosmic Laundry Store'],
  slogan: 'Made to be worn. Hard to ignore.',
  motto: 'Doing the Unusual.',
  summary:
    'Cosmic Laundry is a Sri Lankan clothing brand from Mount Lavinia making oversized graphic tees in black and white, with anime, gym, meme, art and custom designs, delivered island-wide.',
  email: 'cosmiclaundry.store@gmail.com',
  phone: '+94 76 131 8353',
  whatsapp: 'https://wa.me/94761318353',
  instagram: 'https://www.instagram.com/cosmiclaundry.co/',
  address: { street: 'No: 26/7 3/3, De Saram Road', locality: 'Mount Lavinia', country: 'LK' },
  logo: '/assets/products/logo-main-480.webp',
  sizes: ['S', 'M', 'L', 'XL', 'XXL'],
  colors: ['Black', 'White'],
  returnDays: 7,
} as const;

export const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Json = Record<string, unknown>;

/** The page's structured data as one <script type="application/ld+json"> tag. */
export function jsonLdTag(nodes: Json[]): string {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes });
  return `<script type="application/ld+json">${json.replace(/</g, '\\u003c')}</script>`;
}

const abs = (origin: string, path: string) => (path.startsWith('http') ? path : origin + path);

export function productImage(p: CatalogProduct): string {
  return p.imageBase ? `${p.imageBase}-${p.defaultColor}.webp` : `/assets/products/${p.id}-${p.defaultColor}.webp`;
}

export const teePath = (p: CatalogProduct) => `/tees/${encodeURIComponent(p.id)}`;
export const laundryPath = (id: string) => `/laundries/${encodeURIComponent(id)}`;

/** Organization and WebSite: on every page, so any page Google or an AI crawler lands on names the brand. */
export function jsonLdSite(origin: string): Json[] {
  return [
    {
      '@type': 'ClothingStore',
      '@id': `${origin}/#organization`,
      name: BRAND.name,
      alternateName: BRAND.alternateName,
      url: `${origin}/`,
      logo: { '@type': 'ImageObject', url: abs(origin, BRAND.logo), width: 240, height: 240 },
      image: abs(origin, BRAND.logo),
      slogan: BRAND.slogan,
      description: BRAND.summary,
      email: BRAND.email,
      telephone: BRAND.phone,
      address: {
        '@type': 'PostalAddress',
        streetAddress: BRAND.address.street,
        addressLocality: BRAND.address.locality,
        addressCountry: BRAND.address.country,
      },
      areaServed: { '@type': 'Country', name: 'Sri Lanka' },
      currenciesAccepted: 'LKR',
      paymentAccepted: 'Credit card, Debit card',
      sameAs: [BRAND.instagram],
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        telephone: BRAND.phone,
        email: BRAND.email,
        areaServed: 'LK',
        availableLanguage: ['English'],
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'LK',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: BRAND.returnDays,
        returnMethod: 'https://schema.org/ReturnByMail',
        merchantReturnLink: `${origin}/returns`,
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: BRAND.name,
      alternateName: BRAND.alternateName,
      url: `${origin}/`,
      inLanguage: 'en',
      publisher: { '@id': `${origin}/#organization` },
    },
  ];
}

export function jsonLdBreadcrumbs(origin: string, trail: { name: string; path: string }[]): Json {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: origin + t.path })),
  };
}

export function jsonLdProduct(origin: string, p: CatalogProduct, c: CatalogCollection | undefined, currency: string): Json {
  const url = origin + teePath(p);
  return {
    '@type': 'Product',
    '@id': `${url}#product`,
    name: p.name,
    description: productDescription(p),
    url,
    image: [abs(origin, productImage(p))],
    sku: p.id,
    brand: { '@type': 'Brand', name: BRAND.name },
    manufacturer: { '@id': `${origin}/#organization` },
    category: 'Apparel & Accessories > Clothing > Shirts & Tops > T-Shirts',
    color: BRAND.colors.join(' / '),
    size: [...BRAND.sizes],
    ...(c ? { additionalProperty: [{ '@type': 'PropertyValue', name: 'Laundry', value: c.name }] } : {}),
    ...(p.price != null
      ? {
          offers: {
            '@type': 'Offer',
            url,
            price: p.price.toFixed(2),
            priceCurrency: currency,
            availability: 'https://schema.org/InStock',
            itemCondition: 'https://schema.org/NewCondition',
            seller: { '@id': `${origin}/#organization` },
          },
        }
      : {}),
  };
}

export function jsonLdItemList(origin: string, name: string, products: CatalogProduct[]): Json {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: products.length,
    itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: origin + teePath(p), name: p.name })),
  };
}

export function jsonLdPage(origin: string, type: string, path: string, name: string, description: string, extra: Json = {}): Json {
  return {
    '@type': type,
    '@id': `${origin}${path}#webpage`,
    url: origin + path,
    name,
    description,
    isPartOf: { '@id': `${origin}/#website` },
    about: { '@id': `${origin}/#organization` },
    inLanguage: 'en',
    ...extra,
  };
}

export const productDescription = (p: CatalogProduct) =>
  `${p.description || `${p.name} oversized graphic tee.`} Black or white, sizes S–XXL.`;

// ---- Plain-HTML page copy for crawlers that don't run JavaScript ----

const money = (p: CatalogProduct, currency: string) =>
  p.price == null ? 'Price to be confirmed' : `${currency === 'LKR' ? 'Rs.' : currency} ${p.price.toLocaleString('en-US')}`;

const nav = () =>
  `<nav aria-label="Shop"><ul><li><a href="/">Home</a></li><li><a href="/laundries">All Laundries</a></li><li><a href="/about">About Cosmic Laundry</a></li><li><a href="/contact">Contact</a></li><li><a href="/returns">Returns &amp; exchanges</a></li></ul></nav>`;

function teeItem(p: CatalogProduct, catalog: CatalogData, withLaundry = false) {
  const c = catalog.collections.find((x) => x.id === p.collection);
  return `<li><a href="${teePath(p)}">${esc(p.name)}</a>${withLaundry && c ? ` (${esc(c.name)})` : ''}: ${esc(p.description)} ${esc(money(p, catalog.commerce.currency))}.</li>`;
}

/** Wraps page copy so the storefront can hide it until app.js replaces it. */
export const copyWrap = (inner: string) => `<div class="crawl-copy">${inner}${nav()}</div>`;

export function copyHome(catalog: CatalogData) {
  const laundries = catalog.collections
    .map((c) => `<li><a href="${laundryPath(c.id)}">${esc(c.name)}</a>: ${esc(c.tagline)} ${esc(c.description)}</li>`)
    .join('');
  return copyWrap(
    `<h1>Cosmic Laundry</h1><p>${esc(BRAND.slogan)}</p><p>${esc(BRAND.summary)}</p>` +
      `<h2>The Laundries</h2><ul>${laundries}</ul>` +
      `<h2>All tees</h2><ul>${catalog.products.map((p) => teeItem(p, catalog, true)).join('')}</ul>`,
  );
}

export function copyLaundries(catalog: CatalogData, title: string, collections: CatalogCollection[]) {
  const sections = collections
    .map((c) => {
      const tees = catalog.products.filter((p) => p.collection === c.id);
      return `<section><h2><a href="${laundryPath(c.id)}">${esc(c.name)}</a></h2><p>${esc(c.tagline)} ${esc(c.description)}</p><ul>${tees.map((p) => teeItem(p, catalog)).join('')}</ul></section>`;
    })
    .join('');
  return copyWrap(`<h1>${esc(title)}</h1><p>Oversized graphic tees in black and white, sizes S–XXL, from ${esc(BRAND.name)}.</p>${sections}`);
}

export function copyLaundry(catalog: CatalogData, c: CatalogCollection) {
  const tees = catalog.products.filter((p) => p.collection === c.id);
  return copyWrap(
    `<h1>${esc(c.name)}</h1><p>${esc(c.tagline)}</p><p>${esc(c.description)}</p>` +
      `<h2>Tees in ${esc(c.name)}</h2><ul>${tees.map((p) => teeItem(p, catalog)).join('')}</ul>`,
  );
}

export function copyTee(catalog: CatalogData, p: CatalogProduct, c: CatalogCollection | undefined) {
  return copyWrap(
    `<h1>${esc(p.name)}</h1>` +
      (c ? `<p>From <a href="${laundryPath(c.id)}">${esc(c.name)}</a>.</p>` : '') +
      `<p>${esc(p.description)}</p><ul><li>Price: ${esc(money(p, catalog.commerce.currency))}</li><li>Colours: Black or white</li><li>Sizes: S, M, L, XL, XXL</li><li>Fit: oversized</li></ul>` +
      `<p>Add it to your laundry basket and check out; pay securely by card. You’ll get a tracking number when your order is dispatched. Returns and exchanges within ${BRAND.returnDays} days: see <a href="/returns">Returns &amp; exchanges</a>.</p>`,
  );
}

export function copyAbout() {
  return copyWrap(
    `<h1>About Cosmic Laundry</h1><p>Wear your character. Your way.</p>` +
      `<p>We believe what you wear should be more than just something you throw on. It should say a little something about you.</p>` +
      `<p>Cosmic Laundry was created around one simple idea: bringing comfort, character and a little humour into everyday wear. We create clothing featuring creative graphics and characters that let you express your personality without saying a word.</p>` +
      `<h2>Comfort without compromise.</h2><p>We focus on materials that feel light and comfortable against your body, especially in warm weather, while maintaining quality, structure and shape.</p>` +
      `<h2>A little character. A lot of personality.</h2><p>From familiar characters to playful designs, every print brings a little personality into your everyday wardrobe.</p>` +
      `<h2>Made for wherever life takes you.</h2><p>Gym sessions. Beach days. Lazy afternoons. Everyday adventures. No dress codes. No special occasions. No rules.</p>` +
      `<p>${esc(BRAND.motto)} Your character. Your comfort. Your everyday uniform.</p>`,
  );
}

export function copyContact() {
  return copyWrap(
    `<h1>Contact Cosmic Laundry</h1><p>Questions about an order, a size or a custom design? Message us directly.</p><ul>` +
      `<li>WhatsApp: <a href="${BRAND.whatsapp}">${esc(BRAND.phone)}</a> (the quickest reply)</li>` +
      `<li>Instagram: <a href="${BRAND.instagram}">@cosmiclaundry.co</a></li>` +
      `<li>Phone: <a href="tel:+94761318353">076 131 8353</a></li>` +
      `<li>Email: <a href="mailto:${BRAND.email}">${esc(BRAND.email)}</a> (orders, returns and custom work)</li>` +
      `<li>Address: ${esc(BRAND.address.street)}, ${esc(BRAND.address.locality)}, Sri Lanka. We deliver island-wide.</li></ul>`,
  );
}

export function copyReturns() {
  return copyWrap(
    `<h1>Return &amp; Exchange Policy</h1>` +
      `<p>You may request a return, refund or exchange within ${BRAND.returnDays} days of receiving your order. Items must be unworn, unwashed and unaltered, with tags attached, in their original packaging with the invoice.</p>` +
      `<p>Exchanges are generally dispatched within 2 working days, subject to stock; a collection and re-delivery fee of Rs. 500 may apply. Refunds cover the order value excluding the original delivery charge and are generally processed within 2 working days of receiving the returned package.</p>`,
  );
}

export const copySimple = (title: string, text: string) => copyWrap(`<h1>${esc(title)}</h1><p>${esc(text)}</p>`);
