import type { MetadataRoute } from 'next';

// /manifest.webmanifest: name and icons for home-screen shortcuts and search engines' site name.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cosmic Laundry',
    short_name: 'Cosmic Laundry',
    description: 'Oversized graphic tees in black and white from Sri Lanka.',
    start_url: '/',
    display: 'browser',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
