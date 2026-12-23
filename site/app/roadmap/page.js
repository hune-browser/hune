import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { TrailScene } from '../../components/pages/TrailScene';
import { repo } from '../../components/links';
import { ahead, stops } from '../../content/roadmap';
import '../sections.css';
import './roadmap.css';
import '../pages.css';
import './trail.css';

const title = 'Hune roadmap: what is out, what comes next | Hune';
const description = 'Where Hune stands and where it goes: version 1 is out for Windows; a signed installer, macOS, Linux and import from more browsers are ahead.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/roadmap' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/roadmap', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

export default function Roadmap() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />

      <main className="m-wrap">
        <header className="p-head">
          <h1 className="m-title">Where Hune is going</h1>
          <p className="m-lede">An order, not a promise: nothing here has a date. The work happens in the open, on <a href={repo}>GitHub</a>.</p>
        </header>

        <TrailScene stops={stops} />

        <div className="tr-ahead-cols">
          {ahead.map((c) => (
            <section key={c.name} aria-label={c.name}>
              <h2>{c.name}</h2>
              <p>{c.text}</p>
              <ul>
                {c.items.map(([t, n]) => <li key={n}><a href={`${repo}/issues/${n}`}>{t}<span>#{n}</span></a></li>)}
              </ul>
            </section>
          ))}
        </div>

        <p className="p-p tr-end">What is already out is in the <a href="/releases">releases</a>. Something missing? <a href={`${repo}/issues`}>Open an issue</a>.</p>
      </main>

      <Footer home={false} />
    </div>
  );
}
