import { storefrontResponse } from '@/lib/storefront/page';

// The Return & Exchange Policy page. public/app.js draws the policy text; this sets the title and share preview.
export const revalidate = 3600;

export function GET() {
  return storefrontResponse({
    title: 'Return & Exchange Policy | Cosmic Laundry',
    description:
      'Request a return, refund or exchange within 7 days of receiving your Cosmic Laundry order. Requirements, process, timelines and contact details.',
    path: '/returns',
  });
}
