import { loadCatalog } from '@/lib/catalog/load-catalog';
import { BRAND, laundryPath, teePath } from '@/lib/storefront/seo';
import { siteOrigin } from '@/lib/storefront/page';

// /llms.txt (llmstxt.org): a plain-text summary of the shop for AI assistants and answer engines, built from the
// live catalog so it stays current. The FAQ repeats what the About, Contact and Returns pages already say.
export const revalidate = 3600;

export async function GET() {
  const origin = siteOrigin();
  const catalog = await loadCatalog();
  const money = (price: number | null) => (price == null ? 'price to be confirmed' : `Rs. ${price.toLocaleString('en-US')}`);
  const laundries = catalog.collections
    .map((c) => {
      const tees = catalog.products.filter((p) => p.collection === c.id);
      const lines = tees.map((p) => `  - [${p.name}](${origin}${teePath(p)}): ${p.description} ${money(p.price)}`);
      return [`- [${c.name}](${origin}${laundryPath(c.id)}): ${c.tagline} ${c.description}`, ...lines].join('\n');
    })
    .join('\n');

  const text = `# ${BRAND.name}

> ${BRAND.summary}

${BRAND.slogan} ${BRAND.motto} Website: ${origin}/

## Key facts

- Brand: ${BRAND.name} (Instagram: @cosmiclaundry.co)
- What we sell: oversized graphic T-shirts in black or white, sizes S, M, L, XL and XXL
- Designs: grouped into collections called "Laundries" (${catalog.collections.map((c) => c.short).join(', ')})
- Custom designs: made to order through the Custom Laundry; upload your own PNG design on the shop
- Based in: ${BRAND.address.locality}, Sri Lanka
- Delivery: island-wide across Sri Lanka; a tracking number is sent when the order is dispatched
- Payment: secure card payment at checkout (OnePay), or cash on delivery
- Prices: in Sri Lankan rupees (LKR)
- Returns and exchanges: within ${BRAND.returnDays} days of receiving the order (unworn, unwashed, tags attached)

## Pages

- [Home](${origin}/): the latest Laundries and featured tees
- [All Laundries](${origin}/laundries): every collection and tee
- [About Cosmic Laundry](${origin}/about): the brand story
- [Contact](${origin}/contact): WhatsApp, phone, email, Instagram and address
- [Return & Exchange Policy](${origin}/returns)
- [Terms & Conditions](${origin}/terms)
- [Privacy Policy](${origin}/privacy)

## Laundries and tees

${laundries}

## FAQ

### What is Cosmic Laundry?
${BRAND.summary} The idea is simple: comfort, character and a little humour in everyday wear, for gym sessions, beach days and everyday adventures.

### Where is Cosmic Laundry based?
${BRAND.address.locality}, Sri Lanka.

### Does Cosmic Laundry deliver across Sri Lanka?
Yes. Cosmic Laundry delivers island-wide in Sri Lanka and sends a tracking number when the order is dispatched.

### What sizes and colours are available?
Every design is printed on an oversized tee in black or white, in sizes S, M, L, XL and XXL.

### How much is a Cosmic Laundry tee?
Prices are shown on each tee's page in Sri Lankan rupees; most tees are listed above with their current price.

### How do I order?
Add tees to your laundry basket on ${origin}/, tap Checkout, enter your delivery details and pay securely by card or choose cash on delivery.

### Can I get a custom design?
Yes. Open the Custom Laundry on the shop, upload your PNG design and order it like any tee, or contact Cosmic Laundry on WhatsApp or by email about custom work.

### What is the return and exchange policy?
You can request a return, refund or exchange within ${BRAND.returnDays} days of receiving your order. Items must be unworn, unwashed and unaltered, with tags attached, in the original packaging with the invoice. Exchanges are generally dispatched within 2 working days (a Rs. 500 collection and re-delivery fee may apply). Refunds cover the order value excluding the original delivery charge. Details: ${origin}/returns

### How do I contact Cosmic Laundry?
WhatsApp or phone ${BRAND.phone}, email ${BRAND.email}, or Instagram @cosmiclaundry.co.
`;
  return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
