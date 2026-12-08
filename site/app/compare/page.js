import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { DeviceCard } from '../../components/DeviceCard';
import { BrowserLogo } from '../../components/BrowserLogo';
import { CompareTable } from '../../components/CompareTable';
import { repo } from '../../components/links';
import { CHECKED, columns, rows, groups, notShipped, measured } from '../../content/compare';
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
          <h3 className="c-sub">What Hune does not have yet</h3>
          <ul className="c-list">
            {notShipped.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </section>

        <section aria-labelledby="c-perf-title" className="c-block">
          <h2 id="c-perf-title" className="c-h">Measured on one PC</h2>
          <p className="c-text">
            Same method and same local pages for every browser, one throwaway profile each, five rounds interleaved,
            median shown. {measured.machine}. Measured {measured.date}.
          </p>
          <div className="c-perf-wrap">
            <table className="c-perf">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Measure</span></th>
                  {measured.columns.map((n, i) => <th scope="col" key={n} data-us={i === 0 ? '' : undefined}>{n}</th>)}
                </tr>
              </thead>
              <tbody>
                {measured.rows.map((r) => {
                  const nums = r.values.filter((v) => v !== null);
                  const bestV = r.better === 'low' ? Math.min(...nums) : Math.max(...nums);
                  return (
                    <tr key={r.label}>
                      <th scope="row">{r.label}{r.unit && <small> {r.unit}</small>}</th>
                      {r.values.map((v, i) => (
                        <td key={i} data-us={i === 0 ? '' : undefined} data-best={v === bestV ? '' : undefined}>{v === null ? 'n/a' : v}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="c-text c-text-small">Bold marks the best value of each row. Versions: {measured.versions.join(', ')}.</p>

          <div className="c-take">
            {measured.takeaways.map(([h, b]) => (
              <div key={h}>
                <h3 className="c-sub c-sub-first">{h}</h3>
                <p className="c-text">{b}</p>
              </div>
            ))}
          </div>
          <ul className="c-list c-text-small">
            {measured.notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
          <p className="c-text c-text-small">
            Method and definitions: <a href={`${repo}/blob/bench-browsers/gecko/docs/bench-browsers.md`}>bench-browsers.md</a> in the repository.
            What Hune sends, and when: the Privacy section of <a href="/docs#privacy">the documentation</a>.
          </p>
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
