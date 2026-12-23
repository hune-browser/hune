'use client';

import { BrowserLogo } from '../BrowserLogo';
import { Land } from './Land';
import { PlayButton, useLoop } from './useLoop';

// The measured figures, one measure at a time: a column per browser standing on the sand, always from zero and in the same
// order. The lines below are the same measures in words; they follow each other until the visitor picks one.
const HOLDS = [4200, 4200, 4200, 4200, 4200];
const IDS = ['hune', 'zen', 'firefox', 'chrome', 'edge'];
const show = (v, unit) => (unit === 'ms' && v >= 1000 ? `${(v / 1000).toFixed(1)} s` : unit === 'ms' ? `${v} ms` : unit === 'MB' ? `${v} MB` : `${v}`);

export function MeasureScene({ columns, picks }) {
  const loop = useLoop(HOLDS);
  const { root, i, go, playing } = loop;
  const { label, unit, values } = picks[i];
  const max = Math.max(...values);
  return (
    <div className="ms" ref={root} onPointerDown={loop.take} onKeyDown={loop.take}>
      <Land className="ms-stage">
        <p className="ms-h"><b key={label}>{label}</b><span>Lower is better</span></p>
        <ul className="ms-cols" aria-label={label}>
          {columns.map((name, n) => (
            <li key={name} data-us={n === 0 || undefined} style={{ '--v': values[n] / max, '--n': n }}>
              <span className="ms-v">{show(values[n], unit)}</span>
              <i aria-hidden="true" />
              <span className="ms-n"><BrowserLogo id={IDS[n]} />{name}</span>
            </li>
          ))}
        </ul>
        <PlayButton loop={loop} />
      </Land>
      <ol className="ms-picks">
        {picks.map((p, n) => (
          <li key={p.label}>
            <button type="button" onClick={() => go(n)} aria-pressed={n === i}>
              <span className="p-bar" aria-hidden="true"><i style={{ animationDuration: `${HOLDS[n]}ms` }} data-run={(playing && n === i) || undefined} /></span>
              <b>{p.short}</b><span>{p.say}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
