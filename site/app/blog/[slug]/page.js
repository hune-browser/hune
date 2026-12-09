import { notFound } from 'next/navigation';
import { Nav } from '../../../components/Nav';
import { Footer } from '../../../components/sections/Footer';
import { SmoothScroll } from '../../../components/SmoothScroll';
import { BlogHero } from '../../../components/BlogArt';
import { BlogBody, sections } from '../../../components/BlogBody';
import { BlogMotion } from '../../../components/BlogMotion';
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
  const title = `${p.title.replace(/\.$/, '')} | Hune`;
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

const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function Post({ params }) {
  const p = bySlug((await params).slug);
  if (!p) notFound();
  const toc = sections(p.body);
  return (
    <div className="m-sheet r-page" id="top">
      <SmoothScroll />
      <Nav home={false} />
      <BlogMotion className="m-wrap c-page b-post">
        <p className="b-back"><a href="/blog">All posts</a></p>
        <header className="b-head">
          <p className="m-kicker">{p.tag}{p.draft && <span className="b-draft">Draft</span>}</p>
          <h1 className="m-title">{p.title}</h1>
          <p className="b-dek">{p.description}</p>
          <p className="b-meta"><time dateTime={p.date}>{longDate(p.date)}</time><span aria-hidden="true">·</span>{p.minutes} min read</p>
        </header>
        <div className="b-post-hero"><BlogHero kind={p.art} /></div>
        <article className="b-article">
          <nav className="b-toc" aria-label="In this post">
            <p className="b-toc-title">In this post</p>
            <ol>{toc.map(([id, t]) => <li key={id}><a href={`#${id}`}>{t}</a></li>)}</ol>
          </nav>
          <BlogBody body={p.body} />
        </article>
      </BlogMotion>
      <Footer home={false} />
    </div>
  );
}
