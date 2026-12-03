import { storefrontResponse } from '@/lib/storefront/page';

// Terms & Conditions. public/app.js draws the text; this sets the title and share preview.
export const revalidate = 3600;

export function GET() {
  return storefrontResponse({
    title: 'Terms & Conditions | Cosmic Laundry',
    description: 'The terms for using the Cosmic Laundry website and placing an order: orders, payment, artwork, delivery, returns and your rights.',
    path: '/terms',
  });
}
