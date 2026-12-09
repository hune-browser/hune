import { notFound } from 'next/navigation';
import { Nav } from '../../../components/Nav';
import { Footer } from '../../../components/sections/Footer';
import { SmoothScroll } from '../../../components/SmoothScroll';
import { BlogBody, inline, plain, longDate } from '../../../components/BlogBody';
import { PostCard } from '../../../components/PostCard';
import { headerSvg } from '../../../components/blogArt';
import { CopyButton, ReadingProgress } from '../../../components/BlogClient';
import { repo } from '../../../components/links';
import { posts, bySlug } from '../../../content/blog';
import { SETS, DATA, machine } from '../../../content/bench';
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
      isAccessibleForFree: true,
      citation: p.sources.map(([, href]) => (href.startsWith('/') ? `${siteUrl}${href}` : href)),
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
    // The post's own measurements, downloadable (content/bench.js)
    ...(p.dataset ? [{
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: 'Five browsers measured on one Windows PC: memory, start time, processor',
      description: `Hune, Zen, Firefox, Chrome and Edge (and DuckDuckGo on a first start) measured on one PC (${machine}): memory at idle and with ten tabs, processes, idle processor, start to first page, heavy page load and a JavaScript test. Medians of five rounds, first start and normal use.`,
      url,
      creator: hune,
      dateModified: SETS.warm.date,
      temporalCoverage: `${SETS.first.date}/${SETS.warm.date}`,
      isAccessibleForFree: true,
      measurementTechnique: 'Local test pages served to each browser on a throwaway profile, five rounds, median kept; memory as the private working set of all its processes.',
      variableMeasured: SETS.warm.rows.map((r) => r.label),
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${siteUrl}${DATA.json}` },
        { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${siteUrl}${DATA.csv}` },
      ],
    }] : []),
  ];
}

const host = (href) => (href.startsWith('/') ? 'hunebrowser.app' : new URL(href).hostname.replace(/^www\./, ''));

const cite = (p) => `Hune team. “${p.title}” Hune blog, ${longDate(p.date)}, updated ${longDate(p.updated)}. ${siteUrl}/blog/${p.slug}`;

// Plain share links: no script, no tracking, nothing loaded until clicked
const shares = (p) => {
  const u = encodeURIComponent(`${siteUrl}/blog/${p.slug}`);
  const t = encodeURIComponent(p.title);
  return [
    ['X', `https://x.com/intent/post?url=${u}&text=${t}`],
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${t}`],
    ['Hacker News', `https://news.ycombinator.com/submitlink?u=${u}&t=${t}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
  ];
};

export default async function Post({ params }) {
  const p = bySlug((await params).slug);
  if (!p) notFound();
  // A published post never points at a draft
  const related = p.related.map((s) => bySlug(s)).filter((r) => r && (!r.draft || p.draft));

  return (
    <div className="m-sheet r-page" id="top">
      <SmoothScroll />
      <ReadingProgress />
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
              <ol>{p.sources.map(([label, href]) => <li key={href}>{inline(`{${label}|${href}}`)} <span className="b-src-host">{host(href)}</span></li>)}</ol>
            </section>
          </div>

          <section className="b-about" aria-labelledby="about">
            <h2 id="about" className="b-about-k">About this post</h2>
            <p className="b-about-by">Written by the Hune team. Published <time dateTime={p.date}>{longDate(p.date)}</time>, last updated <time dateTime={p.updated}>{longDate(p.updated)}</time>. Every fact links to its source; if one is out of date, <a href={`${repo}/issues`} target="_blank" rel="noopener">tell us</a>.</p>
            <div className="b-cite">
              <p><span className="b-about-k">Cite this page</span> <span className="b-cite-text">{cite(p)}</span></p>
              <CopyButton text={cite(p)} label="Copy the citation" className="b-chip">Copy citation</CopyButton>
            </div>
            <div className="b-share">
              <span className="b-about-k">Share</span>
              <CopyButton label="Copy the link to this post" className="b-chip">Copy link</CopyButton>
              {shares(p).map(([label, href]) => <a key={label} className="b-chip" href={href} target="_blank" rel="noopener">{label}</a>)}
            </div>
          </section>

          <aside className="b-cta" aria-labelledby="cta">
            <h2 id="cta">{p.cta.title}</h2>
            <p>{p.cta.text}</p>
            <div className="b-cta-links">
              {p.cta.links.map(([label, href], j) => <a key={href} className={j === 0 ? 'btn' : 'btn btn-text'} href={href}>{label}</a>)}
            </div>
          </aside>
        </article>

        <section className="b-related" aria-labelledby="more">
          <h2 id="more" className="m-kicker">Keep reading</h2>
          {related.length > 0 && <ul className="b-grid">{related.map((r) => <li key={r.slug}><PostCard post={r} level={3} /></li>)}</ul>}
          <ul className="b-next">
            {[['Hune next to other browsers', 'Every cell sourced, memory measured.', '/compare'], ['Roadmap', 'What is done, what comes next.', '/roadmap'], ['Changelog', 'Each release, what changed.', '/changelog']].map(([t, d, href]) => (
              <li key={href}><a href={href}><strong>{t}</strong><span>{d}</span></a></li>
            ))}
          </ul>
        </section>
      </main>
      <Footer home={false} />
    </div>
  );
}
