import { storefrontResponse } from '@/lib/storefront/page';

// Contact page. public/app.js draws the page; this sets the title and share preview.
export const revalidate = 3600;

export function GET() {
  return storefrontResponse({
    title: 'Contact | Cosmic Laundry',
    description: 'Questions about an order, sizing or a custom design? Reach Cosmic Laundry on WhatsApp, by phone, email or Instagram.',
    path: '/contact',
  });
}
