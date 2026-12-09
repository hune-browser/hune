import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { SmoothScroll } from '../../components/SmoothScroll';
import { BlogHero } from '../../components/BlogArt';
import { BlogMotion } from '../../components/BlogMotion';
import { localePosts } from '../../content/blog';

const posts = localePosts();
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import './blog.css';

const title = 'Blog | Hune';
const description = 'Long reads from the Hune project: leaving Arc, and the first public version of Hune.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/blog' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/blog', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function Blog() {
  return (
    <div className="m-sheet r-page" id="top">
      <SmoothScroll />
      <Nav home={false} />
      <BlogMotion className="m-wrap c-page">
        <header className="r-head">
          <p className="m-kicker">Blog</p>
          <h1 className="m-title">Notes from the mast.</h1>
          <p className="m-lede">Long reads on switching browsers and on what Hune is, with a source behind every fact.</p>
        </header>
        <ul className="b-grid">
          {posts.map((p) => (
            <li key={p.slug}>
              <a className="b-card" href={`/blog/${p.slug}`}>
                <div className="b-card-art"><BlogHero kind={p.art} card /></div>
                <div className="b-card-body">
                  <p className="b-meta">{p.tag}{p.draft && <span className="b-draft">Draft</span>}</p>
                  <h2>{p.title}</h2>
                  <p>{p.description}</p>
                  <p className="b-meta"><time dateTime={p.date}>{longDate(p.date)}</time><span aria-hidden="true">·</span>{p.minutes} min read</p>
                </div>
              </a>
            </li>
          ))}
        </ul>
      </BlogMotion>
      <Footer home={false} />
    </div>
  );
}
