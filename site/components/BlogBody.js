import { existsSync } from 'node:fs';
import path from 'node:path';
import { columns as cmpColumns, rows as cmpRows, CHECKED, measured } from '../content/compare';

// The blocks of a post (see content/blog.js). Each block type has its look here; posts carry only data.

// {label|/path} is a link (external ones open in a new tab), **text** is bold
export function inline(text) {
  return text.split(/(\{[^}]+\}|\*\*[^*]+\*\*)/).map((part, i) => {
    const link = part.match(/^\{(.+)\|(.+)\}$/);
    if (link) return link[2].startsWith('/') ? <a key={i} href={link[2]}>{link[1]}</a> : <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

export const slug = (t) => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The section headings of a body, for the contents list
export const sections = (body) => body.filter(([t]) => t === 'h').map(([, v]) => [slug(v), v]);

export const IMAGE = { width: 1920, height: 1080 };
export const imageSrc = (id) => `/blog/${id}.webp`;
// Images are made by scripts/render-blog.mjs. Until it has run, the page says which one is missing instead of a broken image.
const rendered = (id) => existsSync(path.join(process.cwd(), 'public', 'blog', `${id}.webp`));

export function BlogImage({ id, alt, className, eager = false }) {
  if (!rendered(id)) {
    return <div className={`${className} b-pending`} role="img" aria-label={alt}><span>Image not rendered yet: {id}</span></div>;
  }
  return <img className={className} src={imageSrc(id)} alt={alt} width={IMAGE.width} height={IMAGE.height} loading={eager ? 'eager' : 'lazy'} decoding="async" />;
}

const levelLabel = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Table({ head, rows, caption, children }) {
  return (
    <figure className="b-table">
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
    <Table head={['', ...cols.map(([, c]) => c.name)]} caption={`From {the compare page|/compare}, checked on ${longDate(CHECKED)} against each browser’s own pages; the sources are listed there, column by column. Unclear means the page did not say.`}>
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

function Measured({ labels }) {
  return (
    <Table head={['', ...measured.columns]} caption={`Medians of five rounds on one PC (${measured.machine}), measured ${longDate(measured.date)}; Hune again on ${longDate(measured.huneDate)}, DuckDuckGo on ${longDate(measured.ddgDate)}. Lower is better. Method and caveats on {the compare page|/compare}.`}>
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

const calloutLabel = { tip: 'Tip', note: 'Note', warn: 'Before you go' };

export function BlogBody({ body }) {
  return body.map(([type, v, ...rest], i) => {
    switch (type) {
      case 'p':
        return <p key={i}>{inline(v)}</p>;
      case 'h':
        return <h2 key={i} id={slug(v)}>{v}</h2>;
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
      case 'img':
        return (
          <figure key={i} className="b-figure">
            <BlogImage id={v} alt={rest[0]} className="b-img" />
            {rest[1] && <figcaption>{inline(rest[1])}</figcaption>}
          </figure>
        );
      case 'table':
        return <Table key={i} {...v} />;
      case 'compare':
        return <Compare key={i} {...v} />;
      case 'measured':
        return <Measured key={i} labels={v} />;
      default:
        return null;
    }
  });
}
