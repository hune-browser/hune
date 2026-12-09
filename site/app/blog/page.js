import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { BlogVisual } from '../../components/BlogVisual';
import { localePosts } from '../../content/blog';

const posts = localePosts();
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import './blog.css';

const title = 'Blog | Hune';
const description = 'Notes from the Hune project: switching browsers, how we measure, and what is next.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/blog' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/blog', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

export default function Blog() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />
      <main className="m-wrap c-page">
        <header className="r-head">
          <p className="m-kicker">Blog</p>
          <h1 className="m-title">Notes from the mast.</h1>
          <p className="m-lede">Short posts on switching browsers, how Hune is measured and what comes next.</p>
        </header>
        <ul className="b-grid">
          {posts.map((p) => (
            <li key={p.slug}>
              <a className="b-card" href={`/blog/${p.slug}`}>
                <div className="b-card-art"><BlogVisual kind={p.visual} /></div>
                <div className="b-card-body">
                  <p className="b-meta">{p.tag}{p.draft && <span className="b-draft">Draft</span>}</p>
                  <h2>{p.title}</h2>
                  <p>{p.description}</p>
                  <p className="b-meta"><time dateTime={p.date}>{p.date}</time> · {p.minutes} min</p>
                </div>
              </a>
            </li>
          ))}
        </ul>
      </main>
      <Footer home={false} />
    </div>
  );
}
