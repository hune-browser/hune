export const dynamic = 'force-static';

import { siteUrl } from '../content/site';
import { releases } from '../content/roadmap';
import { posts } from '../content/blog';

// Drafts are never in the sitemap, even in development
export default function sitemap() {
  const lastModified = releases[0].date;
  const published = posts.filter((p) => !p.draft);
  return [
    ...['/', '/roadmap', '/changelog', '/docs', '/compare', '/download', '/privacy'].map((path) => ({ url: `${siteUrl}${path}`, lastModified })),
    { url: `${siteUrl}/blog`, lastModified: published.map((p) => p.updated).sort().at(-1) ?? lastModified },
    ...published.map((p) => ({ url: `${siteUrl}/blog/${p.slug}`, lastModified: p.updated })),
  ];
}
