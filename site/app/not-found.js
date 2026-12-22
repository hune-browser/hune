import { Nav } from '../components/Nav';
import { Footer } from '../components/sections/Footer';
import { LostScene } from '../components/pages/LostScene';
import './sections.css';
import './roadmap/roadmap.css';
import './pages.css';
import './lost.css';

export const metadata = {
  title: { absolute: 'Page not found | Hune' },
  alternates: { canonical: null },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />
      <main className="m-wrap">
        <LostScene>
          <div className="lost-say">
            <h1 className="m-title">Nothing here but sand</h1>
            <p>This page does not exist, or the wind moved it.</p>
            <p className="lost-links"><a className="btn" href="/">Home</a><a href="/docs">Docs</a><a href="/releases">Releases</a><a href="/blog">Blog</a></p>
          </div>
        </LostScene>
      </main>
      <Footer home={false} />
    </div>
  );
}
