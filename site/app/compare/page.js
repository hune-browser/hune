import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { BrowserLogo } from '../../components/BrowserLogo';
import { CompareTable } from '../../components/CompareTable';
import { MeasureScene } from '../../components/pages/MeasureScene';
import { repo } from '../../components/links';
import { CHECKED, columns, rows, groups, notShipped, measured, measuredWarm, picks } from '../../content/compare';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../pages.css';
import './compare.css';
import './measures.css';

const title = 'Compare Hune with Firefox, Zen, Arc, Chrome and Brave | Hune';
const description = 'Hune next to Firefox, Zen, Arc, Chrome, Edge, Brave, Vivaldi and DuckDuckGo: measured figures, a feature table with sources, and what Hune does not have yet.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/compare' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/compare', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Figures({ data, caption }) {
  return (
    <>
      <div className="c-perf-wrap" role="region" aria-label={caption} tabIndex={0}>
        <table className="c-perf">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Measure</span></th>
              {data.columns.map((n) => <th scope="col" key={n}>{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => {
              const nums = r.values.filter((v) => v !== null);
              const bestV = r.better === 'low' ? Math.min(...nums) : Math.max(...nums);
              return (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  {r.values.map((v, i) => (
                    <td key={i} data-best={v === bestV ? '' : undefined}>{v === null ? 'n/a' : <>{v}<small>{r.unit}</small></>}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="p-p">The coloured figure is the best of its row. {data.versions.join(', ')}. {data.machine}. <a href={data.run}>The run</a>, {day(data.date)}.</p>
      {data.takeaways.map(([h, b]) => <p className="p-p" key={h}><strong>{h}.</strong> {b}</p>)}
      {data.notes.map((n) => <p className="p-p ms-note" key={n}>{n}</p>)}
    </>
  );
}

export default function Compare() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page">
        <header className="ms-head">
          <h1 className="m-title">Hune next to the others</h1>
          <p className="m-lede">Where it is ahead, where it is behind, and what it does not have yet.</p>
        </header>

        <MeasureScene columns={measured.columns} picks={picks} />
        <p className="p-fine ms-label">
          Hune 1.0.0, not measured again since. {measuredWarm.versions.slice(1).join(', ')}. One GitHub Windows runner, {day(measuredWarm.date)}, five rounds, medians. A desktop PC gives other figures: read the order. <a href="#figures">All the figures</a>
        </p>

        <section aria-labelledby="table-h" className="p-sec">
          <div className="ms-sec-head">
            <h2 id="table-h" className="p-h">Feature by feature</h2>
            <p className="p-p">Hune is version 1.0.3. The other browsers were read on their official pages on {day(CHECKED)}.</p>
          </div>
          <CompareTable columns={columns} rows={rows} groups={groups} />
        </section>

        <section aria-labelledby="not-h" className="p-sec p-two">
          <h2 id="not-h" className="p-h">What Hune does not have yet</h2>
          <ul className="ms-not">
            {notShipped.map(([h, text, href]) => <li key={h}><a href={href}><b>{h}</b><span>{text}</span></a></li>)}
          </ul>
        </section>

        <section aria-labelledby="fig-h" className="p-sec p-two ms-method">
          <h2 id="fig-h" className="p-h">Figures and sources</h2>
          <div className="p-folds">
            <details className="p-fold">
              <summary>Normal use</summary>
              <div id="figures">
                <p className="p-p">The browser has already run once, as it has for anyone who uses it every day.</p>
                <Figures data={measuredWarm} caption="Measured figures, normal use" />
              </div>
            </details>
            <details className="p-fold">
              <summary>First start</summary>
              <div id="first-start">
                <p className="p-p">A brand new profile, with the work a browser does only once.</p>
                <Figures data={measured} caption="Measured figures, first start" />
              </div>
            </details>
            <details className="p-fold">
              <summary>How it was measured</summary>
              <div id="method">
                <p className="p-p">
                  The same local pages and the same method for every browser, five rounds, each round starting them in another
                  order, and the median of the five. The script and its definitions are in the repository:{' '}
                  <a href={`${repo}/blob/v1.0.3/gecko/docs/bench-browsers.md`}>bench-browsers.md</a>.
                </p>
              </div>
            </details>
            <details className="p-fold">
              <summary>Where the table comes from</summary>
              <div id="sources">
                <p className="p-p">Every yes, partly and no comes from an official page. What no page says stays unclear: it is never guessed.</p>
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
                <p className="p-p">Out of date? <a href={`${repo}/issues`}>Open an issue</a> with a link to the source. The logos only name each browser; where they come from is in <a href={`${repo}/blob/main/THIRD-PARTY-NOTICES.md`}>THIRD-PARTY-NOTICES.md</a>.</p>
              </div>
            </details>
          </div>
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
