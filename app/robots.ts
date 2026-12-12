import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/storefront/page';

// /robots.txt. The shop pages are open to every crawler, AI answer engines included (named so it's explicit that
// ChatGPT, Claude, Perplexity, Gemini and Copilot may read and cite the shop). Private areas stay out for everyone.
const PRIVATE = ['/admin', '/checkout', '/account', '/auth', '/api/', '/mock-onepay'];
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Bingbot',
  'CCBot',
];

export default function robots(): MetadataRoute.Robots {
  const base = siteOrigin();
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: '/', disallow: PRIVATE },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
