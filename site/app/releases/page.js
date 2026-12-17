import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { repo } from '../../components/links';
import releases from '../../content/releases.json';
import '../sections.css';
import '../roadmap/roadmap.css';
import './releases.css';

const title = 'Hune releases: every version, newest first | Hune';
const description = 'Every Hune release, newest first, with what was added, changed and fixed in each.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/releases' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/releases', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const types = [['security', 'Security'], ['fixed', 'Fixed'], ['added', 'Added'], ['changed', 'Changed'], ['removed', 'Removed']];
const fmt = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
// The newest releases are open, older ones collapsed
const OPEN = 2;

const Arrow = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 11.5 11.5 4.5M5.75 4.5h5.75v5.75" /></svg>
);

export default function Releases() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap">
        <header className="r-head">
          <p className="m-kicker">Releases</p>
          <h1 className="m-title">Every release.</h1>
          <p className="m-lede">
            Newest first, the same notes as the What&rsquo;s new page in Hune. Milestones and the work behind them are in the <a href="/changelog">changelog</a>; what comes next is on the <a href="/roadmap">roadmap</a>.
          </p>
        </header>

        <div className="rl-list">
          {releases.map((r, i) => (
            <details key={r.version} className="rl" open={i < OPEN}>
              <summary>
                <h2>v{r.version}</h2>
                <time dateTime={r.date}>{fmt(r.date)}</time>
                <span className="rl-chev" aria-hidden="true" />
              </summary>
              <div className="rl-body">
                <p className="rl-sum">{r.summary}</p>
                <p className="rl-links">
                  {r.links.release && <a href={r.links.release}>GitHub release<Arrow /></a>}
                  {r.links.run && <a href={r.links.run}>Workflow run<Arrow /></a>}
                  {r.links.compare && <a href={r.links.compare}>Compare changes<Arrow /></a>}
                </p>
                {types.map(([type, label]) => {
                  const rows = r.lines.filter((l) => l.type === type);
                  if (!rows.length) return null;
                  return (
                    <div key={type} className="rl-row">
                      <span className="rl-tag" data-type={type}>{label}</span>
                      <ul>
                        {rows.map((l) => (
                          <li key={l.text}>
                            {l.text}
                            {l.issue && <> <a className="rl-issue" href={`${repo}/issues/${l.issue}`}>#{l.issue}</a></>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </details>
          ))}
        </div>
      </main>

      <Footer home={false} />
    </div>
  );
}
