import { columns as cmpColumns, rows as cmpRows, CHECKED } from '../content/compare';
import { SETS, machine, row as benchRow } from '../content/bench';
import { figureSvg } from './blogArt';
import { CopyButton } from './BlogClient';

// The blocks of a post (see content/blog.js). Each block type has its look here; posts carry only data.
// Figures (drawings and charts) and tables are numbered in order, "Fig. 1", "Table 1", in their captions.

// {label|/path} is a link (external ones open in a new tab), **text** is bold
export function inline(text) {
  return text.split(/(\{[^}]+\}|\*\*[^*]+\*\*)/).map((part, i) => {
    const link = part.match(/^\{(.+)\|(.+)\}$/);
    if (link) return link[2].startsWith('/') || link[2].startsWith('#') ? <a key={i} href={link[2]}>{link[1]}</a> : <a key={i} href={link[2]} target="_blank" rel="noopener">{link[1]}</a>;
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

// The same text without its marks, for structured data and feeds
export const plain = (t) => t.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/\*\*/g, '');

export const slug = (t) => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const levelLabel = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };
export const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmt = (v, unit) => (unit === 'proc' ? `${v}` : `${v.toLocaleString('en-GB')} ${unit}`);

function Caption({ n, children }) {
  return <figcaption><span className="b-fig-n">{n}</span> {children}</figcaption>;
}

function Table({ head, rows, caption, children, wide = false, id, n }) {
  return (
    <figure className={wide ? 'b-table b-wide' : 'b-table'} id={id}>
      <div className="b-table-scroll" role="region" aria-label={`${n}: ${head.filter(Boolean).join(', ')}`} tabIndex={0}>
        <table>
          <thead><tr>{head.map((h, i) => <th key={i} scope="col" data-us={h === 'Hune' ? '' : undefined}>{h}</th>)}</tr></thead>
          <tbody>{children ?? rows.map((r) => <tr key={r[0]}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{inline(c)}</th> : <td key={j}>{inline(c)}</td>))}</tr>)}</tbody>
        </table>
      </div>
      {caption && <Caption n={n}>{inline(caption)}</Caption>}
    </figure>
  );
}

function Compare({ columns, rows, n }) {
  const cols = columns.map((id) => [cmpColumns.findIndex((c) => c.id === id), cmpColumns.find((c) => c.id === id)]);
  return (
    <Table n={n} wide id="comparison" head={['', ...cols.map(([, c]) => c.name)]} caption={`From {the compare page|/compare}, checked on ${longDate(CHECKED)} against each browser’s own pages; the sources are listed there, column by column. Unclear means the page did not say.`}>
      {rows.map((label) => {
        const r = cmpRows.find((x) => x.label === label);
        return (
          <tr key={label}>
            <th scope="row">{label}</th>
            {cols.map(([i, c]) => {
              const [level, text] = r.cells[i];
              return (
                <td key={c.id} data-us={c.us ? '' : undefined}>
                  <span className="b-cell"><i className="c-dot" data-level={level} aria-label={levelLabel[level]} role="img" />{text}</span>
                </td>
              );
            })}
          </tr>
        );
      })}
    </Table>
  );
}

const setCaption = (set) => (set === 'warm'
  ? `Normal use: each browser had run once before on its profile. Medians of five rounds on one PC (${machine}), ${longDate(SETS.warm.date)}. Lower is better.`
  : `First start: a brand new profile. Medians of five rounds on one PC (${machine}), ${longDate(SETS.first.date)}; Hune again on 9 December 2026, DuckDuckGo on 9 December 2026. Lower is better.`);

// Measured rows as a table, every browser of the set as a column
function Measured({ set = 'first', labels, n, caption, id }) {
  const s = SETS[set];
  const keep = s.columns.map((_, i) => labels.some((l) => benchRow(set, l).values[i] !== null));
  return (
    <Table n={n} wide id={id} head={['', ...s.columns.filter((_, i) => keep[i])]} caption={caption ?? setCaption(set)}>
      {labels.map((label) => {
        const r = benchRow(set, label);
        return (
          <tr key={label}>
            <th scope="row">{label}</th>
            {r.values.map((v, i) => keep[i] && <td key={i} data-us={i === 0 ? '' : undefined} className="b-num">{v === null ? '–' : fmt(v, r.unit)}</td>)}
          </tr>
        );
      })}
    </Table>
  );
}

// One measured row as bars, Hune marked; the shortest bar is the best
function Bars({ set = 'first', label, title, caption, n }) {
  const s = SETS[set];
  const r = benchRow(set, label);
  const items = r.values.map((v, i) => [s.columns[i], v, i]).filter(([, v]) => v !== null);
  const max = Math.max(...items.map(([, v]) => v));
  return (
    <figure className="b-bars">
      <p className="b-bars-title">{title ?? `${label}, ${s.name.toLowerCase()}`}</p>
      <ul className="c-bars">
        {items.map(([name, v, i]) => (
          <li key={name} data-us={i === 0 ? '' : undefined}>
            <span className="c-bars-name">{name}</span>
            <span className="c-bars-track" aria-hidden="true"><span className="c-bars-yes" style={{ width: `${(v / max) * 100}%` }} /></span>
            <span className="c-bars-n">{v.toLocaleString('en-GB')}{r.unit !== 'proc' && <small> {r.unit}</small>}</span>
          </li>
        ))}
      </ul>
      <Caption n={n}>{inline(caption ?? setCaption(set))}</Caption>
    </figure>
  );
}

// The same metric on a first start and in normal use, two bars per browser
function Pairs({ label, title, caption, n }) {
  const a = benchRow('first', label);
  const b = benchRow('warm', label);
  const names = SETS.warm.columns.filter((_, i) => b.values[i] !== null);
  const max = Math.max(...names.map((_, i) => Math.max(a.values[i], b.values[i])));
  return (
    <figure className="b-bars b-pairs">
      <p className="b-bars-title">{title ?? label}</p>
      <p className="b-pairs-key" aria-hidden="true"><span data-k="first">First start</span><span data-k="warm">Normal use</span></p>
      <ul>
        {names.map((name, i) => (
          <li key={name} data-us={i === 0 ? '' : undefined}>
            <span className="b-pairs-name">{name}</span>
            <span className="b-pairs-bars">
              <span className="b-pairs-row" data-k="first"><span className="b-pairs-track" aria-hidden="true"><span style={{ width: `${(a.values[i] / max) * 100}%` }} /></span><span className="b-pairs-n">First start {fmt(a.values[i], a.unit)}</span></span>
              <span className="b-pairs-row" data-k="warm"><span className="b-pairs-track" aria-hidden="true"><span style={{ width: `${(b.values[i] / max) * 100}%` }} /></span><span className="b-pairs-n">Normal use {fmt(b.values[i], b.unit)}</span></span>
            </span>
          </li>
        ))}
      </ul>
      <Caption n={n}>{inline(caption ?? `Same PC and pages; first start on ${longDate(SETS.first.date)} (Hune on 9 December 2026), normal use on ${longDate(SETS.warm.date)}. Lower is better.`)}</Caption>
    </figure>
  );
}

// A few values measured elsewhere (each post links where), drawn like the bars above
function MiniBars({ title, unit = 'ms', items, caption, n }) {
  const max = Math.max(...items.map(([, v]) => v));
  return (
    <figure className="b-bars">
      <p className="b-bars-title">{title}</p>
      <ul className="c-bars b-minibars">
        {items.map(([name, v, us]) => (
          <li key={name} data-us={us ? '' : undefined}>
            <span className="c-bars-name">{name}</span>
            <span className="c-bars-track" aria-hidden="true"><span className="c-bars-yes" style={{ width: `${(v / max) * 100}%` }} /></span>
            <span className="c-bars-n">{v.toLocaleString('en-GB')}<small> {unit}</small></span>
          </li>
        ))}
      </ul>
      <Caption n={n}>{inline(caption)}</Caption>
    </figure>
  );
}

function Timeline({ steps }) {
  return (
    <ol className="b-timeline">
      {steps.map(([iso, title, text], i) => (
        <li key={iso} data-last={i === steps.length - 1 ? '' : undefined}>
          <time dateTime={iso}>{longDate(iso)}</time>
          <strong>{title}</strong>
          <p>{inline(text)}</p>
        </li>
      ))}
    </ol>
  );
}

// A section heading with a stable anchor and a button that copies its link
function Heading({ text }) {
  const id = slug(text);
  return (
    <div className="b-h2">
      <h2 id={id}><a href={`#${id}`}>{text}</a></h2>
      <CopyButton hash={id} label={`Copy the link to “${text}”`}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>
      </CopyButton>
    </div>
  );
}

// A section drawing (components/blogArt.js)
function Figure({ name, label, alt, caption, n }) {
  return (
    <figure className="b-fig">
      <div className="b-art" role="img" aria-label={alt} dangerouslySetInnerHTML={{ __html: figureSvg(name, label) }} />
      <Caption n={n}>{inline(caption)}</Caption>
    </figure>
  );
}

// The facts of the post in a few lines, each with its source
function KeyFacts({ title = 'Key facts', items }) {
  return (
    <aside className="b-keyfacts" aria-label={title}>
      <p className="b-keyfacts-k">{title}</p>
      <ul>{items.map((t) => <li key={t}>{inline(t)}</li>)}</ul>
    </aside>
  );
}

// A quotation from a source (cited), or a line of the post set large (pull: hidden from screen readers, it repeats the text)
function Quote({ text, cite, href, pull = false }) {
  if (pull) return <p className="b-pull" aria-hidden="true">{text}</p>;
  return (
    <figure className="b-quote">
      <blockquote cite={href}><p>{text}</p></blockquote>
      <figcaption>{inline(`{${cite}|${href}}`)}</figcaption>
    </figure>
  );
}

function Steps({ items }) {
  return (
    <ol className="b-steps">
      {items.map(([title, text, tag], i) => (
        <li key={title}>
          <span className="b-steps-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <div>
            {tag && <p className="b-steps-tag">{tag}</p>}
            <h3>{title}</h3>
            <p>{inline(text)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

// Which kind of browser fits whom: plain cards, the facts behind each one linked
function Choose({ items }) {
  return (
    <ul className="b-choose">
      {items.map(([who, pick, why], i) => (
        <li key={who} data-us={/Hune/.test(pick) ? '' : undefined}>
          <p className="b-choose-who">{who}</p>
          <p className="b-choose-pick">{pick}</p>
          <p className="b-choose-why">{inline(why)}</p>
        </li>
      ))}
    </ul>
  );
}

function NextSteps({ items }) {
  return (
    <ul className="b-nextsteps">
      {items.map(([title, text, href]) => {
        const ext = !href.startsWith('/') && !href.startsWith('#');
        return (
          <li key={title}>
            <a href={href} target={ext ? '_blank' : undefined} rel={ext ? 'noopener' : undefined}>
              <strong>{title}</strong><span>{text}</span><i aria-hidden="true">{ext ? '↗' : '→'}</i>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function Downloads({ items }) {
  return (
    <ul className="b-downloads">
      {items.map(([label, href, note]) => (
        <li key={href}><a href={href} download><strong>{label}</strong><span>{note}</span></a></li>
      ))}
    </ul>
  );
}

function Code({ title, text }) {
  return (
    <figure className="b-code">
      <figcaption><span>{title}</span><CopyButton text={text} label={`Copy: ${title}`} className="b-chip">Copy</CopyButton></figcaption>
      <pre tabIndex={0}><code>{text}</code></pre>
    </figure>
  );
}

const CALLOUT = {
  tip: ['Tip', <path key="t" d="M5 12.5l4.5 4.5L19 7.5" />],
  note: ['Note', [<circle key="c" cx="12" cy="12" r="9" />, <path key="p" d="M12 11v6M12 7.5v.01" />]],
  warn: ['Before you go', [<circle key="c" cx="12" cy="13" r="8" />, <path key="p" d="M12 9v4l2.5 2M9.5 2.5h5" />]],
};

export function BlogBody({ body }) {
  let fig = 0;
  let tab = 0;
  const nextFig = () => `Fig. ${(fig += 1)}`;
  const nextTab = () => `Table ${(tab += 1)}`;
  return body.map(([type, v], i) => {
    switch (type) {
      case 'p':
        return <p key={i}>{inline(v)}</p>;
      case 'h':
        return <Heading key={i} text={v} />;
      case 'h3':
        return <h3 key={i}>{v}</h3>;
      case 'ul':
        return <ul key={i} className="b-ul">{v.map((t) => <li key={t}>{inline(t)}</li>)}</ul>;
      case 'points':
        return (
          <ol key={i} className="b-points">
            {v.map(([h, t]) => <li key={h}><strong>{h}.</strong> {inline(t)}</li>)}
          </ol>
        );
      case 'callout': {
        const [label, icon] = CALLOUT[v.kind];
        return (
          <aside key={i} className="b-callout" data-kind={v.kind}>
            <svg className="b-callout-i" viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>
            <div>
              <p className="b-callout-k">{label}</p>
              <p className="b-callout-t">{v.title}</p>
              <p>{inline(v.text)}</p>
            </div>
          </aside>
        );
      }
      case 'keyfacts':
        return <KeyFacts key={i} {...v} />;
      case 'quote':
        return <Quote key={i} {...v} />;
      case 'steps':
        return <Steps key={i} items={v} />;
      case 'choose':
        return <Choose key={i} items={v} />;
      case 'next':
        return <NextSteps key={i} items={v} />;
      case 'downloads':
        return <Downloads key={i} items={v} />;
      case 'code':
        return <Code key={i} {...v} />;
      case 'timeline':
        return <Timeline key={i} steps={v} />;
      case 'figure':
        return <Figure key={i} n={nextFig()} {...v} />;
      case 'bars':
        return <Bars key={i} n={nextFig()} {...v} />;
      case 'pairs':
        return <Pairs key={i} n={nextFig()} {...v} />;
      case 'minibars':
        return <MiniBars key={i} n={nextFig()} {...v} />;
      case 'table':
        return <Table key={i} n={nextTab()} {...v} />;
      case 'compare':
        return <Compare key={i} n={nextTab()} {...v} />;
      case 'measured':
        return <Measured key={i} n={nextTab()} {...v} />;
      default:
        throw new Error(`BlogBody: unknown block ${type}`);
    }
  });
}
