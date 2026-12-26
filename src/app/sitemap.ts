import type { MetadataRoute } from 'next';
import { env } from '@/server/env';
export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/plan', '/how'].map((p) => ({ url: env.url + p }));
}
