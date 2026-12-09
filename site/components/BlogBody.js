import { columns as cmpColumns, rows as cmpRows, CHECKED } from '../content/compare';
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

function Caption({ n, children }) {
  return <figcaption><span className="b-fig-n">{n}</span> {children}</figcaption>;
}

function Table({ head, rows, caption, n }) {
  return (
    <figure className="b-table">
      <div className="b-table-scroll" role="region" aria-label={`${n}: ${head.filter(Boolean).join(', ')}`} tabIndex={0}>
        <table>
          <thead><tr>{head.map((h, i) => <th key={i} scope="col" data-us={h === 'Hune' ? '' : undefined}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{inline(c)}</th> : <td key={j}>{inline(c)}</td>))}</tr>)}</tbody>
        </table>
      </div>
      {caption && <Caption n={n}>{inline(caption)}</Caption>}
    </figure>
  );
}

// A state mark: a tick, a half disc, a cross, or a dashed ring with a question mark
const MARK = {
  yes: <><circle cx="10" cy="10" r="9" className="f" /><path d="M6 10.4l2.7 2.7L14.2 7.4" className="k" /></>,
  part: <><circle cx="10" cy="10" r="8.25" className="s" /><path d="M10 1.75a8.25 8.25 0 0 0 0 16.5z" className="f" /></>,
  no: <><circle cx="10" cy="10" r="8.25" className="s" /><path d="M7 7l6 6M13 7l-6 6" className="x" /></>,
  unclear: <><circle cx="10" cy="10" r="8.25" className="s" strokeDasharray="2.6 2.6" /><path d="M8 8a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.4M10 13.6v.01" className="x" /></>,
};

// Rows of the /compare table as one card per browser (content/compare.js, nothing retyped): the browser, a one-line
// verdict from the post, then each row as a mark, a short label, the state, and compare.js's own wording when it
// says more than the state. Hune's card comes first, across the grid.
function Compare({ columns, rows, verdicts, n }) {
  return (
    <figure className="b-cmp" id="comparison">
      <ul className="b-cmp-grid">
        {columns.map((id) => {
          const i = cmpColumns.findIndex((c) => c.id === id);
          const col = cmpColumns[i];
          return (
            <li key={id} className="b-cmp-card" data-us={col.us ? '' : undefined}>
              <div className="b-cmp-top">
                <h3>{col.name}</h3>
                <span className="b-cmp-engine">{col.engine}</span>
              </div>
              <p className="b-cmp-verdict">{inline(verdicts[id])}</p>
              <ul className="b-cmp-facts">
                {rows.map(([label, short]) => {
                  const [level, text] = cmpRows.find((r) => r.label === label).cells[i];
                  return (
                    <li key={label} data-level={level}>
                      <svg className="b-cmp-mark" viewBox="0 0 20 20" aria-hidden="true">{MARK[level]}</svg>
                      <span className="b-cmp-k" title={label}>{short}</span>
                      <span className="b-cmp-v">{levelLabel[level]}</span>
                      {text !== levelLabel[level] && <span className="b-cmp-d">{text}</span>}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
      <Caption n={n}>{inline(`From {the compare page|/compare}, checked on ${longDate(CHECKED)} against each browser’s own pages; the sources are listed there, column by column. Unclear means the page did not say.`)}</Caption>
    </figure>
  );
}

// A few values, each from a source the post links, as bars (compare.css's bars)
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
      case 'minibars':
        return <MiniBars key={i} n={nextFig()} {...v} />;
      case 'table':
        return <Table key={i} n={nextTab()} {...v} />;
      case 'compare':
        return <Compare key={i} n={nextTab()} {...v} />;
      default:
        throw new Error(`BlogBody: unknown block ${type}`);
    }
  });
}
