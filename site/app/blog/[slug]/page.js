import { notFound } from 'next/navigation';
import { Nav } from '../../../components/Nav';
import { Footer } from '../../../components/sections/Footer';
import { SmoothScroll } from '../../../components/SmoothScroll';
import { BlogBody, inline, plain, longDate } from '../../../components/BlogBody';
import { PostCard } from '../../../components/PostCard';
import { headerSvg } from '../../../components/blogArt';
import { posts, bySlug } from '../../../content/blog';
import { siteUrl } from '../../../content/site';

// English only for now: when a locale is added, read it from the route.
import '../../sections.css';
import '../../roadmap/roadmap.css';
import '../../compare/compare.css';
import '../blog.css';

export const dynamicParams = false;
export const generateStaticParams = () => posts.map(({ slug }) => ({ slug }));

// Made by scripts/render-blog.mjs from the same drawing as the header
const shareImage = (p) => ({ url: `/blog/${p.slug}-og.png`, width: 1200, height: 630, alt: p.alt });

export async function generateMetadata({ params }) {
  const p = bySlug((await params).slug);
  if (!p) return {};
  const url = `/blog/${p.slug}`;
  const image = shareImage(p);
  return {
    title: { absolute: p.seoTitle },
    description: p.description,
    alternates: { canonical: url, types: { 'application/rss+xml': [{ url: '/blog/feed.xml', title: 'Hune blog' }] } },
    robots: p.draft ? { index: false, follow: false } : undefined,
    openGraph: {
      type: 'article', siteName: 'Hune', title: p.seoTitle, description: p.description, url, locale: 'en',
      publishedTime: p.date, modifiedTime: p.updated, authors: ['Hune'], section: p.tag, images: [image],
    },
    twitter: { card: 'summary_large_image', title: p.seoTitle, description: p.description, images: [{ url: image.url, alt: image.alt }] },
  };
}

function jsonLd(p) {
  const url = `${siteUrl}/blog/${p.slug}`;
  const hune = { '@type': 'Organization', name: 'Hune', url: siteUrl, logo: `${siteUrl}/icon-512.png` };
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: p.title,
      description: p.description,
      inLanguage: 'en',
      datePublished: p.date,
      dateModified: p.updated,
      image: [`${siteUrl}/blog/${p.slug}-og.png`],
      wordCount: p.words,
      articleSection: p.tag,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      author: hune,
      publisher: hune,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: plain(a) } })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Hune', item: `${siteUrl}/` },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${siteUrl}/blog` },
        { '@type': 'ListItem', position: 3, name: p.title, item: url },
      ],
    },
  ];
}

export default async function Post({ params }) {
  const p = bySlug((await params).slug);
  if (!p) notFound();
  // A published post never points at a draft
  const related = p.related.map((s) => bySlug(s)).filter((r) => r && (!r.draft || p.draft));

  return (
    <div className="m-sheet r-page" id="top">
      <SmoothScroll />
      <Nav home={false} />
      <main className="m-wrap c-page">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(p)).replace(/</g, '\\u003c') }} />
        <article className="b-post">
          <nav aria-label="Breadcrumb" className="b-crumbs">
            <ol><li><a href="/">Hune</a></li><li><a href="/blog">Blog</a></li><li aria-current="page">{p.tag}</li></ol>
          </nav>

          <header className="b-head">
            <p className="b-meta">
              <span>{p.tag}</span><span aria-hidden="true">·</span><span>{p.minutes} min read</span>
              {p.draft && <span className="b-draft">Draft</span>}
            </p>
            <h1>{p.title}</h1>
            <p className="b-lead">{p.lead}</p>
            <p className="b-date">
              By the Hune team · Published <time dateTime={p.date}>{longDate(p.date)}</time>
              {p.updated !== p.date && <> · Updated <time dateTime={p.updated}>{longDate(p.updated)}</time></>}
            </p>
          </header>

          <figure className="b-cover">
            <div className="b-art" role="img" aria-label={p.alt} dangerouslySetInnerHTML={{ __html: headerSvg(p.motif, p.tag) }} />
          </figure>

          <div className="b-body">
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
          </div>

          <aside className="b-cta" aria-labelledby="cta">
            <h2 id="cta">{p.cta.title}</h2>
            <p>{p.cta.text}</p>
            <div className="b-cta-links">
              {p.cta.links.map(([label, href], j) => <a key={href} className={j === 0 ? 'btn' : 'btn btn-text'} href={href}>{label}</a>)}
            </div>
          </aside>
        </article>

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
