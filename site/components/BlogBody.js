import { columns as cmpColumns, rows as cmpRows, CHECKED, measured } from '../content/compare';
import { figureSvg } from './blogArt';
import { CopyButton } from './BlogClient';

// The blocks of a post (see content/blog.js). Each block type has its look here; posts carry only data.

// {label|/path} is a link (external ones open in a new tab), **text** is bold
export function inline(text) {
  return text.split(/(\{[^}]+\}|\*\*[^*]+\*\*)/).map((part, i) => {
    const link = part.match(/^\{(.+)\|(.+)\}$/);
    if (link) return link[2].startsWith('/') ? <a key={i} href={link[2]}>{link[1]}</a> : <a key={i} href={link[2]} target="_blank" rel="noopener">{link[1]}</a>;
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

// The same text without its marks, for structured data and feeds
export const plain = (t) => t.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/\*\*/g, '');

export const slug = (t) => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const levelLabel = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };
export const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Table({ head, rows, caption, children, wide = false, id }) {
  return (
    <figure className={wide ? 'b-table b-wide' : 'b-table'} id={id}>
      <div className="b-table-scroll" role="region" aria-label={head.filter(Boolean).join(', ')} tabIndex={0}>
        <table>
          <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
          <tbody>{children ?? rows.map((r) => <tr key={r[0]}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{inline(c)}</th> : <td key={j}>{inline(c)}</td>))}</tr>)}</tbody>
        </table>
      </div>
      {caption && <figcaption>{inline(caption)}</figcaption>}
    </figure>
  );
}

function Compare({ columns, rows }) {
  const cols = columns.map((id) => [cmpColumns.findIndex((c) => c.id === id), cmpColumns.find((c) => c.id === id)]);
  return (
    <Table wide id="comparison" head={['', ...cols.map(([, c]) => c.name)]} caption={`From {the compare page|/compare}, checked on ${longDate(CHECKED)} against each browser’s own pages; the sources are listed there, column by column. Unclear means the page did not say.`}>
      {rows.map((label) => {
        const row = cmpRows.find((r) => r.label === label);
        return (
          <tr key={label}>
            <th scope="row">{label}</th>
            {cols.map(([i, c]) => {
              const [level, text] = row.cells[i];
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

const measuredCaption = `Medians of five rounds on one PC (${measured.machine}), measured ${longDate(measured.date)}; Hune again on ${longDate(measured.huneDate)}, DuckDuckGo on ${longDate(measured.ddgDate)}. Lower is better. Method and caveats on {the compare page|/compare}.`;

function Measured({ labels }) {
  return (
    <Table head={['', ...measured.columns]} caption={measuredCaption}>
      {labels.map((label) => {
        const row = measured.rows.find((r) => r.label === label);
        return (
          <tr key={label}>
            <th scope="row">{label}</th>
            {row.values.map((v, i) => <td key={i} data-us={i === 0 ? '' : undefined} className="b-num">{row.unit === 'proc' ? v : `${v} ${row.unit}`}</td>)}
          </tr>
        );
      })}
    </Table>
  );
}

// One measured row as bars (the compare page's bars), Hune first and marked
function Bars({ label }) {
  const row = measured.rows.find((r) => r.label === label);
  const max = Math.max(...row.values);
  return (
    <figure className="b-bars">
      <p className="b-bars-title">{label}, {row.unit}, lower is better</p>
      <ul className="c-bars">
        {row.values.map((v, i) => (
          <li key={measured.columns[i]} data-us={i === 0 ? '' : undefined}>
            <span className="c-bars-name">{measured.columns[i]}</span>
            <span className="c-bars-track" aria-hidden="true"><span className="c-bars-yes" style={{ width: `${(v / max) * 100}%` }} /></span>
            <span className="c-bars-n">{v} <small>{row.unit}</small></span>
          </li>
        ))}
      </ul>
      <figcaption>{inline(measuredCaption)}</figcaption>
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
function Figure({ name, label, alt, caption }) {
  return (
    <figure className="b-fig">
      <div className="b-art" role="img" aria-label={alt} dangerouslySetInnerHTML={{ __html: figureSvg(name, label) }} />
      {caption && <figcaption>{inline(caption)}</figcaption>}
    </figure>
  );
}

const calloutLabel = { tip: 'Tip', note: 'Note', warn: 'Before you go' };

export function BlogBody({ body }) {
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
      case 'callout':
        return (
          <aside key={i} className="b-callout" data-kind={v.kind}>
            <p className="b-callout-k">{calloutLabel[v.kind]}</p>
            <p className="b-callout-t">{v.title}</p>
            <p>{inline(v.text)}</p>
          </aside>
        );
      case 'timeline':
        return <Timeline key={i} steps={v} />;
      case 'figure':
        return <Figure key={i} {...v} />;
      case 'table':
        return <Table key={i} {...v} />;
      case 'compare':
        return <Compare key={i} {...v} />;
      case 'measured':
        return <Measured key={i} labels={v} />;
      case 'bars':
        return <Bars key={i} label={v} />;
      default:
        throw new Error(`BlogBody: unknown block ${type}`);
    }
  });
}
