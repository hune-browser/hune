import { existsSync } from 'node:fs';
import path from 'node:path';
import { notFound } from 'next/navigation';
import { Nav } from '../../../components/Nav';
import { Footer } from '../../../components/sections/Footer';
import { SmoothScroll } from '../../../components/SmoothScroll';
import { BlogBody, BlogImage, inline, sections } from '../../../components/BlogBody';
import { PostCard } from '../../../components/PostCard';
import { posts, bySlug } from '../../../content/blog';
import { siteUrl } from '../../../content/site';

// English only for now: when a locale is added, read it from the route.
import '../../sections.css';
import '../../roadmap/roadmap.css';
import '../../compare/compare.css';
import '../blog.css';

export const dynamicParams = false;
export const generateStaticParams = () => posts.map(({ slug }) => ({ slug }));

// The post's own share card once scripts/render-blog.mjs has made it, the site's until then
const shareImage = (p) => (existsSync(path.join(process.cwd(), 'public', 'blog', `${p.slug}-og.png`))
  ? { url: `/blog/${p.slug}-og.png`, width: 1200, height: 630, alt: p.title }
  : { url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' });

export async function generateMetadata({ params }) {
  const p = bySlug((await params).slug);
  if (!p) return {};
  const title = `${p.title.replace(/\.$/, '')} | Hune`;
  const url = `/blog/${p.slug}`;
  const image = shareImage(p);
  return {
    title: { absolute: title },
    description: p.description,
    alternates: { canonical: url },
    robots: p.draft ? { index: false, follow: false } : undefined,
    openGraph: { type: 'article', siteName: 'Hune', title, description: p.description, url, locale: 'en', publishedTime: p.date, tags: [p.tag], images: [image] },
    twitter: { card: 'summary_large_image', title, description: p.description, images: [image.url] },
  };
}

const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const strip = (t) => t.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/\*\*/g, '');

export default async function Post({ params }) {
  const p = bySlug((await params).slug);
  if (!p) notFound();
  const toc = [...sections(p.body), ['faq', 'Questions'], ['sources', 'Sources']];
  const url = `${siteUrl}/blog/${p.slug}`;
  // A published post never points at a draft
  const related = p.related.map((s) => bySlug(s)).filter((r) => r && (!r.draft || p.draft));
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: p.title,
      description: p.description,
      inLanguage: 'en',
      datePublished: p.date,
      image: `${siteUrl}/blog/${p.cover}.webp`,
      wordCount: p.words,
      articleSection: p.tag,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      author: { '@type': 'Organization', name: 'Hune', url: siteUrl },
      publisher: { '@type': 'Organization', name: 'Hune', url: siteUrl },
      citation: p.sources.map(([, href]) => (href.startsWith('/') ? `${siteUrl}${href}` : href)),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })),
    },
  ];

  return (
    <div className="m-sheet r-page" id="top">
      <SmoothScroll />
      <Nav home={false} />
      <main className="m-wrap c-page b-post">
        {!p.draft && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />}
        <nav aria-label="Breadcrumb" className="b-back"><a href="/blog">← All posts</a></nav>

        <header className="b-head">
          <p className="b-meta">
            <span>{p.tag}</span><span aria-hidden="true">·</span><span>{p.minutes} min read</span>
            {p.draft && <span className="b-draft">Draft</span>}
          </p>
          <h1>{p.title}</h1>
          <p className="b-lead">{p.lead}</p>
          <p className="b-date">Published <time dateTime={p.date}>{longDate(p.date)}</time> by the Hune team</p>
        </header>

        <BlogImage id={p.cover} alt={p.coverAlt} className="b-cover" eager />

        <div className="b-layout">
          <aside className="b-aside">
            <nav className="b-toc" aria-label="In this post">
              <p className="b-toc-title">In this post</p>
              <ol>{toc.map(([id, t]) => <li key={id}><a href={`#${id}`}>{t}</a></li>)}</ol>
            </nav>
          </aside>

          <article className="b-article">
            <BlogBody body={p.body} />

            <section className="b-faq" aria-labelledby="faq">
              <h2 id="faq">Questions</h2>
              {p.faq.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{inline(a)}</p>
                </details>
              ))}
            </section>

            <section className="b-sources" aria-labelledby="sources">
              <h2 id="sources">Sources</h2>
              <ul>{p.sources.map(([label, href]) => <li key={href}>{inline(`{${label}|${href}}`)}</li>)}</ul>
            </section>
          </article>
        </div>

        <aside className="b-cta" aria-labelledby="cta">
          <h2 id="cta">{p.cta.title}</h2>
          <p>{p.cta.text}</p>
          <div className="b-cta-links">
            {p.cta.links.map(([label, href], j) => <a key={href} className={j === 0 ? 'btn' : 'btn btn-text'} href={href}>{label}</a>)}
          </div>
        </aside>

        {related.length > 0 && (
          <section className="b-related" aria-labelledby="more">
            <h2 id="more" className="m-kicker">More from the blog</h2>
            <ul className="b-grid">{related.map((r) => <li key={r.slug}><PostCard post={r} level={3} /></li>)}</ul>
          </section>
        )}
      </main>
      <Footer home={false} />
    </div>
  );
}
