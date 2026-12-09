import { notFound } from 'next/navigation';
import { Nav } from '../../../components/Nav';
import { Footer } from '../../../components/sections/Footer';
import { BlogVisual } from '../../../components/BlogVisual';
import { BlogBody } from '../../../components/BlogBody';
import { posts, bySlug } from '../../../content/blog';

// English only for now: when a locale is added, read it from the route.
import '../../sections.css';
import '../../roadmap/roadmap.css';
import '../../compare/compare.css';
import '../blog.css';

export const dynamicParams = false;
export const generateStaticParams = () => posts.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }) {
  const p = bySlug((await params).slug);
  if (!p) return {};
  const title = `${p.title} | Hune`;
  const url = `/blog/${p.slug}`;
  return {
    title: { absolute: title },
    description: p.description,
    alternates: { canonical: url },
    robots: p.draft ? { index: false, follow: false } : undefined,
    openGraph: { type: 'article', siteName: 'Hune', title, description: p.description, url, locale: 'en', publishedTime: p.date, images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
    twitter: { card: 'summary_large_image', title, description: p.description, images: ['/twitter-image'] },
  };
}

export default async function Post({ params }) {
  const p = bySlug((await params).slug);
  if (!p) notFound();
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />
      <main className="m-wrap c-page b-post">
        <p className="b-back"><a href="/blog">All posts</a></p>
        <header className="r-head">
          <p className="m-kicker">{p.tag}{p.draft && <span className="b-draft">Draft</span>}</p>
          <h1 className="m-title">{p.title}</h1>
          <p className="b-meta"><time dateTime={p.date}>{p.date}</time> · {p.minutes} min read</p>
        </header>
        <div className="b-hero"><BlogVisual kind={p.visual} /></div>
        <article className="b-article"><BlogBody body={p.body} /></article>
      </main>
      <Footer home={false} />
    </div>
  );
}
