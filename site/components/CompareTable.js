'use client';

import { useEffect, useRef, useState } from 'react';
import { BrowserLogo } from './BrowserLogo';

const label = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };

// A row differs when at least one browser has an answer that is known (not Unclear) and not the same as Hune's.
const differs = (r) => {
  const hune = r.cells[0][0];
  return r.cells.slice(1).some(([l]) => l !== 'unclear' && l !== hune);
};

export function CompareTable({ columns, rows, groups }) {
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [stuck, setStuck] = useState(false);
  // On a narrow screen the table shows Hune and one other browser (measures.css)
  const [pick, setPick] = useState('firefox');
  const mark = useRef(null);
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
  // The browsers share what the feature column leaves, evenly (a long name only widens its column if it cannot fit)
  const colWidth = `${78 / columns.length}%`;

  // The header row is stuck once the top of the table has passed under the nav (compare.css, --c-top)
  useEffect(() => {
    const top = parseFloat(getComputedStyle(mark.current).getPropertyValue('--c-top')) || 0;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < e.rootBounds.top), { rootMargin: `${-top}px 0px 0px 0px` });
    io.observe(mark.current);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div className="c-tools">
        <div className="c-legend" aria-label="Legend">
          <span><i className="c-dot" data-level="yes" />Yes</span>
          <span><i className="c-dot" data-level="part" />Partly</span>
          <span><i className="c-dot" data-level="no" />No</span>
          <span><i className="c-dot" data-level="unclear" />Unclear</span>
        </div>
        <label className="c-switch">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
          <span aria-hidden="true" className="c-switch-ui" />
          Only where Hune differs
        </label>
      </div>
      <div className="c-pick" role="group" aria-label="Browser shown next to Hune">
        {columns.filter((c) => !c.us).map((c) => (
          <button key={c.id} type="button" aria-pressed={pick === c.id} onClick={() => setPick(c.id)}><BrowserLogo id={c.id} />{c.name}</button>
        ))}
      </div>
      <span className="c-stick" ref={mark} aria-hidden="true" />
      <div className="c-scroll" role="region" aria-label="Feature comparison">
        <table className="c-table c-main" data-stuck={stuck ? '' : undefined}>
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Feature</span></th>
              {columns.map((c) => (
                <th key={c.id} scope="col" data-us={c.us ? '' : undefined} data-pick={pick === c.id ? '' : undefined} style={{ width: colWidth }}>
                  <BrowserLogo id={c.id} />
                  <span className="c-th-name">{c.name}</span>
                  <span className="c-th-eng">{c.engine}</span>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map(([g, names]) => {
            const shown = names.filter((n) => !onlyDiff || differs(byLabel[n]));
            if (!shown.length) return null;
            return (
              <tbody key={g}>
                <tr className="c-group"><th scope="rowgroup" colSpan={columns.length + 1}>{g}</th></tr>
                {shown.map((n) => {
                  const r = byLabel[n];
                  return (
                    <tr key={n}>
                      <th scope="row">{r.label}</th>
                      {r.cells.map(([level, text], i) => (
                        <td key={columns[i].id} data-us={columns[i].us ? '' : undefined} data-pick={pick === columns[i].id ? '' : undefined} data-note={level === 'unclear' ? undefined : text}>
                          <i className="c-dot" data-level={level} />
                          <span className="c-cell"><span className="sr-only">{label[level]}: </span>{level === 'unclear' ? 'Not confirmed' : text}</span>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
    </>
  );
}
