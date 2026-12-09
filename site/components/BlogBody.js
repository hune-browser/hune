import { measured } from '../content/compare';
import { BlogDiagram } from './BlogDiagram';

// {text|/path} becomes a link
function inline(text) {
  return text.split(/(\{[^}]+\})/).map((part, i) => {
    const m = part.match(/^\{(.+)\|(.+)\}$/);
    return m ? <a key={i} href={m[2]}>{m[1]}</a> : part;
  });
}

function Memory() {
  const idle = measured.rows.find((r) => r.label === 'Memory, idle');
  const ten = measured.rows.find((r) => r.label === 'Memory, 10 tabs');
  const max = Math.max(...ten.values);
  return (
    <figure className="b-fig">
      {[[idle, 'Idle'], [ten, 'Ten tabs']].map(([row, label]) => (
        <div key={label} className="b-mem">
          <p className="b-mem-title">{label}, MB</p>
          <ul>
            {measured.columns.map((n, i) => (
              <li key={n} data-us={i === 0 ? '' : undefined}>
                <span>{n}</span>
                <span className="b-mem-track"><span style={{ width: `${(row.values[i] / max) * 100}%` }} /></span>
                <span className="b-mem-n">{row.values[i]}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <figcaption>Median of five rounds. Measured {measured.date} (Hune {measured.huneDate}, DuckDuckGo {measured.ddgDate}). {measured.machine}.</figcaption>
    </figure>
  );
}

export function BlogBody({ body }) {
  return body.map(([type, v], i) => {
    if (type === 'h') return <h2 key={i} className="b-h">{v}</h2>;
    if (type === 'p') return <p key={i} className="c-text b-p">{inline(v)}</p>;
    if (type === 'ul') return <ul key={i} className="c-list b-ul">{v.map((t) => <li key={t}>{inline(t)}</li>)}</ul>;
    if (type === 'note') return <p key={i} className="b-note">{inline(v)}</p>;
    if (type === 'memory') return <Memory key={i} />;
    if (type === 'diagram') return <BlogDiagram key={i} name={v} />;
    return null;
  });
}
