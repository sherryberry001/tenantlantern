import type { MetadataRoute } from 'next';
import { slugs } from '@/lib/docs';
import { FOOTER, SITE } from '@/lib/site';

export const dynamic = 'force-static';
export default function sitemap(): MetadataRoute.Sitemap { return [...new Set(['', ...FOOTER.flatMap(([, l]) => l.map(([h]) => h)), ...slugs.map((s) => `/docs/${s}`)])].map((p) => ({ url: SITE.url + p })); }
