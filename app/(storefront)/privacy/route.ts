import { storefrontResponse } from '@/lib/storefront/page';

// Privacy Policy. public/app.js draws the text; this sets the title and share preview.
export const revalidate = 3600;

export function GET() {
  return storefrontResponse({
    title: 'Privacy Policy | Cosmic Laundry',
    description: 'How Cosmic Laundry collects, uses, stores and shares personal information, and the privacy rights you have.',
    path: '/privacy',
  });
}
