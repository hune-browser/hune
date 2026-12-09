import { columns as cmpColumns, rows as cmpRows, CHECKED, measured } from '../content/compare';
import { BlogArt } from './BlogArt';
import { BrowserLogo } from './BrowserLogo';

// {text|/path} becomes a link
export function inline(text) {
  return text.split(/(\{[^}]+\})/).map((part, i) => {
    const m = part.match(/^\{(.+)\|(.+)\}$/);
    return m ? <a key={i} href={m[2]}>{m[1]}</a> : part;
  });
}

export const slug = (t) => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The section headings of a body, for the contents list
export const sections = (body) => body.filter(([t]) => t === 'h').map(([, v]) => [slug(v), v]);

const levelLabel = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };

function Compare({ columns, rows }) {
  const cols = columns.map((id) => [cmpColumns.findIndex((c) => c.id === id), cmpColumns.find((c) => c.id === id)]);
  return (
    <figure className="b-table-wrap b-compare" data-rise="">
      <div className="b-table-scroll" role="region" aria-label="Comparison, scrolls sideways on small screens" tabIndex={0}>
        <table className="b-table">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Feature</span></th>
              {cols.map(([, c]) => (
                <th key={c.id} scope="col" data-us={c.us ? '' : undefined}>
                  <BrowserLogo id={c.id} className="b-cmp-logo" />
                  <span>{c.name}</span>
                  <span className="b-cmp-eng">{c.engine}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((label) => {
              const row = cmpRows.find((r) => r.label === label);
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {cols.map(([i, c]) => {
                    const [level, text] = row.cells[i];
                    return (
                      <td key={c.id} data-us={c.us ? '' : undefined}>
                        <i className="c-dot" data-level={level} aria-label={levelLabel[level]} role="img" />
                        <span>{text}</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <figcaption>From {inline('{the compare page|/compare}')}, checked on {CHECKED} against each browser’s own pages; the sources are listed there, column by column. Unclear means the page did not say.</figcaption>
    </figure>
  );
}

function Memory() {
  const idle = measured.rows.find((r) => r.label === 'Memory, idle');
  const ten = measured.rows.find((r) => r.label === 'Memory, 10 tabs');
  const max = Math.max(...ten.values);
  return (
    <figure className="b-fig" data-rise="">
      {[[idle, 'Idle'], [ten, 'Ten tabs']].map(([row, label]) => (
        <div key={label} className="b-mem">
          <p className="b-mem-title">{label}, MB</p>
          <ul>
            {measured.columns.map((n, i) => (
              <li key={n} data-us={i === 0 ? '' : undefined}>
                <span>{n}</span>
                <span className="b-mem-track"><span data-bar="" style={{ width: `${(row.values[i] / max) * 100}%` }} /></span>
                <span className="b-mem-n">{row.values[i]}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <figcaption>Private working set of every process, median of five rounds, on small local pages. Measured {measured.date} (Hune {measured.huneDate}, DuckDuckGo {measured.ddgDate}). {measured.machine}. One PC: a snapshot, not a verdict.</figcaption>
    </figure>
  );
}

function Mark({ state }) {
  return (
    <svg className="b-fit-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d={state === 'yes' ? 'M6 12.5l4 4 8-9' : 'M7 12h10'} />
    </svg>
  );
}

export function BlogBody({ body }) {
  let n = 0;
  return body.map(([type, v, extra], i) => {
    switch (type) {
      case 'lede':
        return <p key={i} className="b-lede">{inline(v)}</p>;
      case 'h':
        n += 1;
        return (
          <h2 key={i} id={slug(v)} className="b-h" data-rise="">
            <span className="b-h-n" aria-hidden="true">{String(n).padStart(2, '0')}</span>
            {v}
          </h2>
        );
      case 'p':
        return <p key={i} className="b-p">{inline(v)}</p>;
      case 'quote':
        return (
          <blockquote key={i} className="b-quote">
            <svg className="b-quote-gust" viewBox="0 0 240 24" aria-hidden="true"><path data-draw="" d="M2 14 C 50 2, 90 24, 140 12 S 210 6, 238 12" /></svg>
            <p data-words="">{v}</p>
          </blockquote>
        );
      case 'art':
        return <BlogArt key={i} name={v} caption={extra} />;
      case 'checks':
        return (
          <ul key={i} className="b-checks">
            {v.map(([h, t], j) => (
              <li key={h} data-rise="">
                <span className="b-checks-n" aria-hidden="true">{String(j + 1).padStart(2, '0')}</span>
                <strong>{h}</strong>
                <span>{inline(t)}</span>
              </li>
            ))}
          </ul>
        );
      case 'steps':
        return (
          <ol key={i} className="b-steps">
            {v.map(([h, t]) => (
              <li key={h} data-rise="">
                <strong>{h}</strong>
                <span>{inline(t)}</span>
              </li>
            ))}
          </ol>
        );
      case 'table':
        return (
          <figure key={i} className="b-table-wrap" data-rise="">
            <div className="b-table-scroll" role="region" aria-label={v.caption} tabIndex={0}>
              <table className="b-table b-table-2">
                <thead><tr>{v.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {v.rows.map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{inline(b)}</td></tr>)}
                </tbody>
              </table>
            </div>
            {v.caption && <figcaption>{v.caption}</figcaption>}
          </figure>
        );
      case 'compare':
        return <Compare key={i} {...v} />;
      case 'fit':
        return (
          <div key={i} className="b-fit">
            {[['yes', v.yesTitle ?? 'A good fit if', v.yes], ['no', v.noTitle ?? 'Not yet a fit if', v.no]].map(([state, title, items]) => (
              <section key={state} className="b-fit-col" data-state={state} data-rise="">
                <h3>{title}</h3>
                <ul>{items.map((t) => <li key={t}><Mark state={state} /><span>{inline(t)}</span></li>)}</ul>
              </section>
            ))}
          </div>
        );
      case 'timeline':
        return (
          <figure key={i} className="b-timeline" data-rise="">
            <ol>
              {v.items.map(([date, t]) => (
                <li key={date}>
                  <span className="b-tl-dot" aria-hidden="true" />
                  <strong>{date}</strong>
                  <span>{t}</span>
                </li>
              ))}
            </ol>
            <figcaption>Source: <a href={v.source[1]}>{v.source[0]}</a></figcaption>
          </figure>
        );
      case 'memory':
        return <Memory key={i} />;
      case 'note':
        return <p key={i} className="b-note">{inline(v)}</p>;
      case 'cta':
        return (
          <aside key={i} className="b-cta" data-rise="">
            <svg className="b-cta-gust" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true">
              <path data-draw="" d="M0 80 C 120 40, 220 110, 340 70 S 520 30, 600 60" />
              <path data-draw="" d="M0 100 C 140 70, 260 120, 380 92 S 540 70, 600 84" />
            </svg>
            <h2>{v.title}</h2>
            <p>{v.text}</p>
            <div className="b-cta-links">
              {v.links.map(([label, href], j) => (
                <a key={href} className={j === 0 ? 'btn' : 'btn btn-text'} href={href}>{label}</a>
              ))}
            </div>
          </aside>
        );
      case 'sources':
        return (
          <section key={i} className="b-sources" aria-label="Sources">
            <h2>Sources</h2>
            <ul>{v.map(([label, href]) => <li key={href}><a href={href}>{label}</a></li>)}</ul>
          </section>
        );
      default:
        return null;
    }
  });
}
