import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { DeviceCard } from '../../components/DeviceCard';
import { BrowserLogo } from '../../components/BrowserLogo';
import { CompareTable } from '../../components/CompareTable';
import { repo } from '../../components/links';
import { CHECKED, columns, rows, groups, notShipped } from '../../content/compare';
import '../sections.css';
import '../roadmap/roadmap.css';
import './compare.css';

export const metadata = {
  title: 'Compare',
  alternates: { canonical: '/compare' },
  openGraph: { title: 'Compare | Hune', url: '/compare' },
  description: 'Hune next to Firefox, Zen, Arc, Chrome, Edge, Brave and Vivaldi: a feature table with sources.',
};

export default function Compare() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page">
        <header className="r-head">
          <p className="m-kicker">Compare</p>
          <h1 className="m-title">Hune next to the others.</h1>
          <p className="m-lede">
            Eight browsers, one table. Each cell is a filled dot for yes, a half dot for partly, an empty ring for no, and a
            dashed ring where it could not be confirmed on an official page: those are never guessed. Checked on {CHECKED}.
          </p>
        </header>

        <section aria-labelledby="c-table-title" className="c-block c-first">
          <h2 id="c-table-title" className="sr-only">Feature by feature</h2>
          <CompareTable columns={columns} rows={rows} groups={groups} />
          <p className="c-text c-text-small c-note">
            Performance figures are not compared here: Hune has only been measured against Zen so far, with the results
            in <a href={`${repo}/blob/243e1ad/gecko/docs/light.md`}>the repository</a>. Other browsers will be measured before they are shown.
          </p>

          <h3 className="c-sub">What Hune does not have yet</h3>
          <ul className="c-list">
            {notShipped.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </section>

        <section aria-labelledby="c-src-title" className="c-block">
          <h2 id="c-src-title" className="c-h">Sources, checked {CHECKED}</h2>
          <div className="c-src">
            {columns.map((c, i) => (
              <details key={c.id}>
                <summary><BrowserLogo id={c.id} /><span>{c.name}</span></summary>
                {c.note && <p className="c-src-note">{c.note}</p>}
                <ul className="c-src-notes">
                  {rows.filter((r) => r.cells[i][0] !== 'unclear').map((r) => (
                    <li key={r.label}><span>{r.label}</span>{r.cells[i][1]}</li>
                  ))}
                </ul>
                <ul className="c-src-links">
                  {c.sources.map(([t, href]) => <li key={href}><a href={href} rel="noopener noreferrer">{t}</a></li>)}
                </ul>
              </details>
            ))}
          </div>
          <p className="c-text c-text-small">Browsers change quickly. If a cell is out of date, please <a href={`${repo}/issues`}>open an issue</a> with a link to the source. Logos only name each browser; their provenance is in THIRD-PARTY-NOTICES.md in the repository.</p>
        </section>

        <section aria-labelledby="c-dev-title" className="c-block">
          <h2 id="c-dev-title" className="c-h">Your own browser</h2>
          <DeviceCard />
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
