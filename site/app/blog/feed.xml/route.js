export const dynamic = 'force-static';

import { localePosts, listed } from '../../../content/blog';
import { siteUrl } from '../../../content/site';

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rfc822 = (d) => new Date(`${d}T12:00:00Z`).toUTCString();

// RSS 2.0, published posts only (drafts too in development, like the index)
export function GET() {
  const posts = localePosts().filter(listed).sort((a, b) => b.date.localeCompare(a.date));
  const items = posts.map((p) => {
    const url = `${siteUrl}/blog/${p.slug}`;
    return `    <item>
      <title>${esc(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <category>${esc(p.tag)}</category>
      <description>${esc(p.description)}</description>
    </item>`;
  }).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Hune blog</title>
    <link>${siteUrl}/blog</link>
    <atom:link href="${siteUrl}/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Long reads from the Hune browser project.</description>
    <language>en</language>
${posts.length ? `    <lastBuildDate>${rfc822(posts.map((p) => p.updated).sort().at(-1))}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
