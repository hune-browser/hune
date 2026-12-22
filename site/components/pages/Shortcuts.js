'use client';

import { useState } from 'react';
import { shortcuts } from '../../content/shortcuts';

const keysOf = (s) => s.split(/\+(?=.)/).flatMap((k) => (k.includes(' to ') ? [k] : [k]));

export function Shortcuts() {
  const [q, setQ] = useState('');
  const words = q.trim().toLowerCase();
  const found = shortcuts
    .map(([group, rows]) => [group, rows.filter(([k, a]) => !words || `${k} ${a}`.toLowerCase().includes(words))])
    .filter(([, rows]) => rows.length);
  return (
    <div className="ks">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a shortcut" aria-label="Find a shortcut" />
      <div className="ks-groups">
        {found.map(([group, rows]) => (
          <section key={group} aria-label={group}>
            <h4>{group}</h4>
            <dl>
              {rows.map(([k, a, own]) => (
                <div key={k}>
                  <dt>{keysOf(k).map((c) => <kbd key={c}>{c}</kbd>)}</dt>
                  <dd>{a}{own && <i title="Hune’s own"><span className="sr-only">, Hune’s own</span></i>}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {!found.length && <p className="p-p">Nothing by that name.</p>}
    </div>
  );
}
