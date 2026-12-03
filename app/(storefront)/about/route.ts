import { storefrontResponse } from '@/lib/storefront/page';

// About Cosmic Laundry. public/app.js draws the page; this sets the title and share preview.
export const revalidate = 3600;

export function GET() {
  return storefrontResponse({
    title: 'About Cosmic Laundry | Cosmic Laundry',
    description: 'Wear your character. Your way. Everyday wear with creative graphics and characters, made for comfort wherever life takes you.',
    path: '/about',
  });
}
