import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { DeviceCard } from '../../components/DeviceCard';
import { BrowserLogo } from '../../components/BrowserLogo';
import { repo } from '../../components/links';
import { CHECKED, columns, rows, groups, notShipped, bench } from '../../content/compare';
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
const rowByLabel = Object.fromEntries(rows.map((r) => [r.label, r]));

// Same data as the table: a feature count per browser. Unclear cells are in neither count.
const scores = columns.map((c, i) => ({
  ...c,
  yes: rows.filter((r) => r.cells[i][0] === 'yes').length,
  part: rows.filter((r) => r.cells[i][0] === 'part').length,
}));
const total = rows.length;
const ranked = [...scores].sort((a, b) => b.yes + b.part / 2 - (a.yes + a.part / 2));

const big = [
  ['Idle memory', '743', '773', 'MB'],
  ['Memory with 10 tabs', '1015', '1049', 'MB'],
  ['Idle processes', '7', '10', ''],
];

export default function Compare() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page">
        <header className="r-head">
          <p className="m-kicker">Compare</p>
          <h1 className="m-title">Hune next to the others.</h1>
          <p className="m-lede">
            What each browser does, as far as its own pages say, checked on {CHECKED}. Where a claim could not be
            confirmed, it says Unclear instead of a guess. Hune’s column comes from this <a href={repo}>repository</a>.
          </p>
        </header>

        <section className="c-block c-sum" aria-labelledby="c-sum-title">
          <h2 id="c-sum-title" className="c-h">At a glance</h2>
          <div className="c-sum-grid">
            <div>
              <h3 className="c-sub c-sub-first">Features each browser has, out of {total}</h3>
              <ol className="c-bars">
                {ranked.map((c) => (
                  <li key={c.id} data-us={c.us ? '' : undefined}>
                    <span className="c-bars-name"><BrowserLogo id={c.id} />{c.name}</span>
                    <span className="c-bars-track" role="img" aria-label={`${c.name}: ${c.yes} yes and ${c.part} partly, out of ${total}`}>
                      <span className="c-bars-yes" style={{ width: `${(c.yes / total) * 100}%` }} />
                      <span className="c-bars-part" style={{ width: `${(c.part / total) * 100}%` }} />
                    </span>
                    <span className="c-bars-n">{c.yes}{c.part ? <small> +{c.part}</small> : null}</span>
                  </li>
                ))}
              </ol>
              <p className="c-text c-text-small">
                Solid bar: cells marked Yes. Lighter bar, and the number after the plus: Partly. Unclear cells count for
                nothing, so a browser with many of them is under-counted, not marked down. This counts features, not how
                well they work.
              </p>
            </div>
            <div className="c-big">
              <h3 className="c-sub c-sub-first">Measured, Hune and Zen, {bench.date}</h3>
              <ul>
                {big.map(([k, a, b, u]) => (
                  <li key={k}>
                    <span className="c-big-k">{k}</span>
                    <span className="c-big-v"><strong>{a}</strong>{u && <small> {u}</small>}<em>Hune</em></span>
                    <span className="c-big-v c-big-o"><strong>{b}</strong>{u && <small> {u}</small>}<em>Zen</em></span>
                  </li>
                ))}
              </ul>
              <p className="c-text c-text-small">One PC, one day, Hune against Zen only. Lower is better, and the gaps are small.</p>
            </div>
          </div>
          <p className="c-ahead">
            <strong>Where the others are ahead.</strong> Hune has no public build yet and is Windows only; the others
            ship today, and Firefox, Zen and Brave are confirmed on Windows, macOS and Linux. In the latest run Zen
            started faster (2936 against 3140 ms). Several browsers are marked Unclear on rows where they may well do as
            much as Hune.
          </p>
        </section>

        <section aria-labelledby="c-table-title" className="c-block">
          <h2 id="c-table-title" className="c-h">Feature by feature</h2>
          <div className="c-legend" aria-label="Legend">
            <span><i className="c-dot" data-level="yes" />Yes</span>
            <span><i className="c-dot" data-level="part" />Partly</span>
            <span><i className="c-dot" data-level="no" />No</span>
            <span><i className="c-dot" data-level="unclear" />Unclear</span>
            <span className="c-legend-note">Hover a dot for the detail. Every detail is listed under Sources.</span>
          </div>
          <div className="c-scroll" role="region" aria-label="Feature comparison, scrolls sideways on small screens" tabIndex={0}>
            <table className="c-table">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Feature</span></th>
                  {columns.map((c) => (
                    <th key={c.id} scope="col" data-us={c.us ? '' : undefined}>
                      <BrowserLogo id={c.id} />
                      <span className="c-th-name">{c.name}</span>
                      <span className="c-th-eng">{c.engine}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map(([g, names]) => (
                <tbody key={g}>
                  <tr className="c-group"><th scope="rowgroup" colSpan={columns.length + 1}>{g}</th></tr>
                  {names.map((n) => {
                    const r = rowByLabel[n];
                    return (
                      <tr key={n}>
                        <th scope="row">{r.label}</th>
                        {r.cells.map(([level, text], i) => (
                          <td key={columns[i].id} data-us={columns[i].us ? '' : undefined} data-note={level === 'unclear' ? undefined : text}>
                            <i className="c-dot" data-level={level} />
                            <span className="sr-only">{label[level]}{level === 'unclear' ? '' : `: ${text}`}</span>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>

          <h3 className="c-sub">Not shipped yet, in Hune’s column</h3>
          <ul className="c-list">
            {notShipped.map((t) => <li key={t}>{t}</li>)}
          </ul>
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
                <tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col" data-us=""><span className="c-th-name">Hune</span></th><th scope="col"><span className="c-th-name">Zen</span></th></tr>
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
            <li>Details: <a href={`${repo}/blob/243e1ad/gecko/docs/autotest.md`}>autotest.md</a> and <a href={`${repo}/blob/243e1ad/gecko/docs/light.md`}>light.md</a> in the repository.</li>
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
