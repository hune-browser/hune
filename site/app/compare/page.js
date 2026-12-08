import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { DeviceCard } from '../../components/DeviceCard';
import { repo } from '../../components/links';
import { CHECKED, columns, rows, notShipped, bench } from '../../content/compare';
import '../sections.css';
import '../roadmap/roadmap.css';
import './compare.css';

export const metadata = {
  title: 'Compare',
  alternates: { canonical: '/compare' },
  openGraph: { title: 'Compare | Hune', url: '/compare' },
  description: 'Hune next to Firefox, Zen, Arc, Chrome, Edge, Brave and Vivaldi: features with sources, and a measured comparison with Zen.',
};

const label = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };

export default function Compare() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page">
        <header className="r-head">
          <p className="m-kicker">Compare</p>
          <h1 className="m-title">Hune next to the others.</h1>
          <p className="m-lede">
            What each browser does, as far as its own pages say. Facts about other browsers were checked on {CHECKED};
            where a claim could not be confirmed, the cell says Unclear instead of a guess. Hune’s column comes from
            this <a href={repo}>repository</a> and says what is not shipped yet.
          </p>
        </header>

        <section aria-labelledby="c-table-title" className="c-block">
          <h2 id="c-table-title" className="c-h">Features</h2>
          <div className="c-scroll" role="region" aria-label="Feature comparison, scrolls sideways on small screens" tabIndex={0}>
            <table className="c-table">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Feature</span></th>
                  {columns.map((c) => <th key={c.id} scope="col" data-us={c.us ? '' : undefined}>{c.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {r.cells.map(([level, text], i) => (
                      <td key={columns[i].id} data-level={level} data-us={columns[i].us ? '' : undefined}>
                        <span className="sr-only">{label[level]}: </span>
                        {text === 'Unclear' ? <em>Unclear</em> : text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="c-legend">
            <span className="c-key" data-level="yes" />Yes
            <span className="c-key" data-level="part" />Partly
            <span className="c-key" data-level="no" />No
            <span className="c-key" data-level="unclear" />Unclear: not confirmed on an official page read on {CHECKED}
          </p>

          <h3 className="c-sub">Not shipped yet, in Hune’s column</h3>
          <ul className="c-list">
            {notShipped.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </section>

        <section aria-labelledby="c-src-title" className="c-block">
          <h2 id="c-src-title" className="c-h">Sources, checked {CHECKED}</h2>
          <div className="c-sources">
            {columns.map((c) => (
              <div key={c.id}>
                <h3>{c.name}</h3>
                {c.note && <p>{c.note}</p>}
                <ul>
                  {c.sources.map(([t, href]) => <li key={href}><a href={href} rel="noopener noreferrer">{t}</a></li>)}
                </ul>
              </div>
            ))}
          </div>
          <p className="c-text c-text-small">Browsers change quickly. If a cell is out of date, please <a href={`${repo}/issues`}>open an issue</a> with a link to the source.</p>
        </section>

        <section aria-labelledby="c-bench-title" className="c-block">
          <h2 id="c-bench-title" className="c-h">Measured: Hune and Zen</h2>
          <p className="c-text">
            Hune was measured against Zen only, on one PC, on {bench.date}. The other browsers were not measured, so
            this page says nothing about how they compare. Figures vary from run to run: read them as a snapshot, not a verdict.
          </p>
          <div className="c-scroll c-scroll-narrow" role="region" aria-label="Measured figures" tabIndex={0}>
            <table className="c-table c-bench">
              <thead>
                <tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col" data-us="">Hune</th><th scope="col">Zen</th></tr>
              </thead>
              <tbody>
                {bench.rows.map(([k, a, b]) => (
                  <tr key={k}><th scope="row">{k}</th><td data-us="">{a}</td><td>{b}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="c-text c-text-small">{bench.earlier} In the latest run Zen started faster.</p>
          <h3 className="c-sub">Method</h3>
          <ul className="c-list">
            <li>Machine: Windows 11, Intel i7-10700K, 16 logical processors, 32 GB of memory.</li>
            <li>Hune’s autotest, compare phase: start time, idle processes and memory, page load, scrolling frames, and memory with 10 tabs of the same page, on local hand-made pages. No network, no real sites. Hune and Zen run in turn in throwaway profiles, so both see the same machine load.</li>
            <li>Each figure is the median of the rounds of the run.</li>
            <li>Details: <a href={`${repo}/blob/gecko/gecko/docs/autotest.md`}>autotest.md</a> and <a href={`${repo}/blob/gecko/gecko/docs/light.md`}>light.md</a> in the repository.</li>
          </ul>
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
