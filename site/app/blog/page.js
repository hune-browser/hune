import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { SmoothScroll } from '../../components/SmoothScroll';
import { PostCard } from '../../components/PostCard';
import { localePosts } from '../../content/blog';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import './blog.css';

const posts = localePosts();

const title = 'Blog | Hune';
const description = 'Long reads from the Hune project: leaving Arc, and the first public version of Hune.';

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
      <SmoothScroll />
      <Nav home={false} />
      <main className="m-wrap c-page">
        <header className="r-head">
          <p className="m-kicker">Blog</p>
          <h1 className="m-title">Notes from the mast.</h1>
          <p className="m-lede">Long reads on switching browsers and on what Hune is, with a source behind every fact.</p>
        </header>
        <ul className="b-grid">
          {posts.map((p, i) => <li key={p.slug}><PostCard post={p} eager={i < 2} /></li>)}
        </ul>
      </main>
      <Footer home={false} />
    </div>
  );
}
