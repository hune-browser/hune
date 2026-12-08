'use client';

import { useState } from 'react';
import { BrowserLogo } from './BrowserLogo';

const label = { yes: 'Yes', part: 'Partly', no: 'No', unclear: 'Unclear' };

// A row differs when at least one browser has an answer that is known (not Unclear) and not the same as Hune's.
const differs = (r) => {
  const hune = r.cells[0][0];
  return r.cells.slice(1).some(([l]) => l !== 'unclear' && l !== hune);
};

export function CompareTable({ columns, rows, groups }) {
  const [onlyDiff, setOnlyDiff] = useState(false);
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));

  return (
    <>
      <div className="c-tools">
        <div className="c-legend" aria-label="Legend">
          <span><i className="c-dot" data-level="yes" />Yes</span>
          <span><i className="c-dot" data-level="part" />Partly</span>
          <span><i className="c-dot" data-level="no" />No</span>
          <span><i className="c-dot" data-level="unclear" />Unclear: not confirmed on an official page, so not guessed</span>
        </div>
        <label className="c-switch">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
          <span aria-hidden="true" className="c-switch-ui" />
          Only where Hune differs
        </label>
      </div>
      <div className="c-scroll" role="region" aria-label="Feature comparison, scrolls sideways on small screens" tabIndex={0}>
        <table className="c-table c-main">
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
                        <td key={columns[i].id} data-us={columns[i].us ? '' : undefined} data-note={level === 'unclear' ? undefined : text}>
                          <i className="c-dot" data-level={level} />
                          <span className="sr-only">{label[level]}{level === 'unclear' ? '' : `: ${text}`}</span>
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
