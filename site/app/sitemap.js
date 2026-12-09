export const dynamic = 'force-static';

import { siteUrl } from '../content/site';
import { releases } from '../content/roadmap';
import { posts } from '../content/blog';

export default function sitemap() {
  const lastModified = releases[0].date;
  return ['/', '/roadmap', '/changelog', '/docs', '/compare', '/blog', ...posts.filter((p) => !p.draft).map((p) => `/blog/${p.slug}`)].map((path) => ({ url: `${siteUrl}${path}`, lastModified }));
}
