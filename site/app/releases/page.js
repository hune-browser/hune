import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { Land } from '../../components/pages/Land';
import { ReleaseNotes } from '../../components/pages/ReleaseNotes';
import releases from '../../content/releases.json';
import { releases as log, commitUrl } from '../../content/roadmap';
import { onFirefox } from '../../content/site';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../pages.css';
import './releases.css';

const title = 'Hune releases: what each version brought | Hune';
const description = 'Every version of Hune, newest first: what was added, changed and fixed, and the road before version 1.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/releases' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/releases', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const month = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
// content/roadmap.js also holds a note per version, which releases.json has in full: only the notes from before version 1 are kept
const before = log.filter((r) => !/^Hune \d/.test(r.title));
const [latest] = releases;

export default function Releases() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />

      <main className="m-wrap">
        <header className="p-head">
          <h1 className="m-title">What each version brought</h1>
          <p className="m-lede">The same notes as the What&rsquo;s new page in Hune. What comes next is on the <a href="/roadmap">roadmap</a>.</p>
        </header>

        <Land className="rn-stage p-scene" behind={<b className="rn-big" aria-hidden="true">{latest.version}</b>}>
          <p className="rn-now"><span>Latest, {month(latest.date)}</span>Hune {latest.version}{onFirefox(latest.version)}</p>
          <a className="btn" href="/download">Download</a>
        </Land>

        <ReleaseNotes releases={releases} />

        <section className="p-sec p-two" aria-labelledby="before-h">
          <h2 className="p-h" id="before-h">Before version 1</h2>
          <div className="p-folds">
            {before.map((r) => (
              <details key={r.title} className="p-fold">
                <summary>{r.title}</summary>
                <div>
                  <p className="p-fine">{month(r.date)}</p>
                  <p className="p-p">{r.summary}</p>
                  <ul className="rn-points">{r.points.map((pt) => <li key={pt}>{pt}</li>)}</ul>
                  {r.sha && <p className="p-p"><a href={commitUrl(r.sha)}>The change on GitHub</a></p>}
                </div>
              </details>
            ))}
          </div>
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
