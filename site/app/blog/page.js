import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { SmoothScroll } from '../../components/SmoothScroll';
import { PostCard } from '../../components/PostCard';
import { localePosts, listed } from '../../content/blog';
import { siteUrl } from '../../content/site';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import './blog.css';

// Newest first; the newest is featured, the rest follow in a grid
const [latest, ...older] = localePosts().filter(listed).sort((a, b) => b.date.localeCompare(a.date));

const title = 'Hune blog: taming your tabs and switching browsers';
const description = 'Long reads from the Hune browser project on keeping tabs under control, leaving Arc and choosing a private browser, with a source behind every fact.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/blog', types: { 'application/rss+xml': [{ url: '/blog/feed.xml', title: 'Hune blog' }] } },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/blog', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const data = [
  { '@context': 'https://schema.org', '@type': 'Blog', name: 'Hune blog', description, url: `${siteUrl}/blog`, publisher: { '@type': 'Organization', name: 'Hune', url: siteUrl } },
  {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Hune', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${siteUrl}/blog` },
    ],
  },
];

export default function Blog() {
  return (
    <div className="m-sheet r-page" id="top">
      <SmoothScroll />
      <Nav home={false} />
      <main className="m-wrap c-page">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
        <header className="r-head">
          <p className="m-kicker">Blog</p>
          <h1 className="m-title">Notes from the mast.</h1>
          <p className="m-lede">Long reads on switching browsers and on what Hune is, with a source behind every fact. Follow them by <a href="/blog/feed.xml">RSS</a>.</p>
        </header>
        {latest && <div className="b-featured"><PostCard post={latest} featured /></div>}
        {older.length > 0 && (
          <ul className="b-grid">
            {older.map((p) => <li key={p.slug}><PostCard post={p} /></li>)}
          </ul>
        )}
      </main>
      <Footer home={false} />
    </div>
  );
}
