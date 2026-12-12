import { infoPage } from '@/lib/storefront/page';

// About Cosmic Laundry. public/app.js draws the page; this sets the title and share preview.
export const revalidate = 3600;

export function GET() {
  return infoPage('about', {
    title: 'About Cosmic Laundry | Cosmic Laundry',
    description: 'Cosmic Laundry is a Sri Lankan clothing brand making oversized graphic tees with creative characters, made for comfort: gym, beach and everyday wear. Wear your character. Your way.',
  });
}
