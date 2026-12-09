import { Fragment } from 'react';
import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { BrowserLogo } from '../../components/BrowserLogo';
import { CompareTable } from '../../components/CompareTable';
import { repo } from '../../components/links';
import { CHECKED, columns, rows, groups, notShipped, measured } from '../../content/compare';
import '../sections.css';
import '../roadmap/roadmap.css';
import './compare.css';

const UNIT_TITLES = { MB: 'Memory, in MB', '': 'Number of processes', '% of one core': 'Processor, in % of one core', ms: 'Time, in ms' };

export const metadata = {
  title: { absolute: 'Compare Hune with Firefox, Zen, Arc, Chrome and Brave | Hune' },
  description: 'Hune next to Firefox, Zen, Arc, Chrome, Edge, Brave, Vivaldi and DuckDuckGo: a feature table with sources, and what Hune does not have yet.',
  alternates: { canonical: '/compare' },
  openGraph: { type: 'website', siteName: 'Hune', title: 'Compare Hune with Firefox, Zen, Arc, Chrome and Brave | Hune', description: 'Hune next to Firefox, Zen, Arc, Chrome, Edge, Brave and Vivaldi: a feature table with sources, and what Hune does not have yet.', url: '/compare', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title: 'Compare Hune with Firefox, Zen, Arc, Chrome and Brave | Hune', description: 'Hune next to Firefox, Zen, Arc, Chrome, Edge, Brave and Vivaldi: a feature table with sources, and what Hune does not have yet.', images: ['/twitter-image'] },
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
            median shown. {measured.machine}. Measured {measured.date}; DuckDuckGo on {measured.ddgDate}, with a method
            difference explained in the notes below.
          </p>
          <div className="c-perf-wrap">
            <table className="c-perf">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Measure</span></th>
                  {measured.columns.map((n, i) => <th scope="col" key={n}>{n}</th>)}
                </tr>
              </thead>
              <tbody>
                {measured.rows.map((r, k) => {
                  const nums = r.values.filter((v) => v !== null);
                  const bestV = r.better === 'low' ? Math.min(...nums) : Math.max(...nums);
                  const head = r.unit !== measured.rows[k - 1]?.unit;
                  return (
                    <Fragment key={r.label}>
                      {head && (
                        <tr className="c-perf-unit">
                          <th scope="colgroup" colSpan={measured.columns.length + 1}>{UNIT_TITLES[r.unit] ?? r.unit}</th>
                        </tr>
                      )}
                      <tr>
                        <th scope="row">{r.label}</th>
                        {r.values.map((v, i) => (
                          <td key={i} data-best={v === bestV ? '' : undefined}>{v === null ? 'n/a' : v}</td>
                        ))}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="c-text c-text-small">The orange figure with a dot is the best value of its row. Versions: {measured.versions.join(', ')}.</p>

          <div className="c-take">
            {measured.takeaways.map(([h, b]) => (
              <div key={h}>
                <h3 className="c-sub c-sub-first">{h}</h3>
                <p className="c-text">{b}</p>
              </div>
            ))}
          </div>
          {measured.notes.map((n) => <p className="c-text c-text-small" key={n}>{n}</p>)}
          <p className="c-text c-text-small">
            Method and definitions: <a href={`${repo}/blob/5622448/gecko/docs/bench-browsers.md`}>bench-browsers.md</a> in the repository.
            What Hune sends, and when: the Privacy section of <a href="/docs#privacy">the documentation</a>.
          </p>
        </section>

        <section aria-labelledby="c-src-title" className="c-block">
          <h2 id="c-src-title" className="c-h">Where the cells come from</h2>
          <p className="c-text">
            Every yes, partly and no above comes from an official page of the browser, read on {CHECKED}. A cell with no
            such page stays dashed. The links are listed per browser; open the notes to see what each cell relies on.
          </p>
          <ul className="c-srcl">
            {columns.map((c, i) => (
              <li key={c.id}>
                <div className="c-srcl-name"><BrowserLogo id={c.id} /><span>{c.name}</span></div>
                <div className="c-srcl-body">
                  {c.note && <p className="c-src-note">{c.note}</p>}
                  <p className="c-srcl-links">
                    {c.sources.map(([t, href], k) => (
                      <span key={href}>{k > 0 && <i aria-hidden="true"> · </i>}<a href={href} rel="noopener noreferrer">{t}</a></span>
                    ))}
                  </p>
                  <details>
                    <summary>Notes per row</summary>
                    <ul>
                      {rows.filter((r) => r.cells[i][0] !== 'unclear').map((r) => (
                        <li key={r.label}><span>{r.label}</span>{r.cells[i][1]}</li>
                      ))}
                    </ul>
                  </details>
                </div>
              </li>
            ))}
          </ul>
          <p className="c-text c-text-small">Browsers change quickly. If a cell is out of date, please <a href={`${repo}/issues`}>open an issue</a> with a link to the source. Logos only name each browser; their provenance is in THIRD-PARTY-NOTICES.md in the repository.</p>
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
