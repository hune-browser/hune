'use client';

import { useState } from 'react';
import { repo } from '../links';

const TYPES = [['security', 'Security'], ['added', 'Added'], ['changed', 'Changed'], ['fixed', 'Fixed'], ['removed', 'Removed']];
const fmt = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
// The first sentence says what changed, the others how it was or how it works
const split = (t) => { const m = t.match(/^(.+?[.!?])\s+(?=[A-Z])(.+)$/s); return m ? [m[1], m[2]] : [t, '']; };

export function ReleaseNotes({ releases }) {
  const [only, setOnly] = useState(null);
  const count = (type) => releases.reduce((n, r) => n + r.lines.filter((l) => l.type === type).length, 0);
  return (
    <>
      <div className="rn-filter" role="group" aria-label="Show">
        <button type="button" aria-pressed={!only} onClick={() => setOnly(null)}>Everything</button>
        {TYPES.filter(([t]) => count(t)).map(([t, label]) => (
          <button key={t} type="button" data-type={t} aria-pressed={only === t} onClick={() => setOnly(only === t ? null : t)}><i />{label}</button>
        ))}
      </div>
      {releases.map((r) => (
        <article key={r.version} id={`v${r.version}`} className="rn" aria-labelledby={`h-${r.version}`}>
          <header>
            <h2 id={`h-${r.version}`}><a href={`#v${r.version}`}>{r.version}</a></h2>
            <time dateTime={r.date}>{fmt(r.date)}</time>
            <p>
              {r.links.release && <a href={r.links.release}>GitHub</a>}
              {r.links.compare && <a href={r.links.compare}>Code</a>}
              {r.links.run && <a href={r.links.run}>Build</a>}
            </p>
          </header>
          <div>
            <p className="rn-sum">{r.summary}</p>
            {TYPES.map(([type, label]) => {
              const lines = r.lines.filter((l) => l.type === type);
              return lines.length > 0 && (
                <section key={type} data-type={type} hidden={only !== null && only !== type}>
                  <h3><i />{label}</h3>
                  <ul>
                    {lines.map((l) => {
                      const [first, rest] = split(l.text);
                      return (
                        <li key={l.text}>
                          <p>{first}{l.issue && <> <a href={`${repo}/issues/${l.issue}`}>#{l.issue}</a></>}</p>
                          {rest && <p className="rn-rest">{rest}</p>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            {only && !r.lines.some((l) => l.type === only) && <p className="rn-none">Nothing of that kind.</p>}
          </div>
        </article>
      ))}
    </>
  );
}
