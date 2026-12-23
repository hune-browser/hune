'use client';

import { Land } from './Land';
import { PlayButton, useLoop } from './useLoop';

// The road so far and ahead, as a trail over the dunes: solid up to the version that is out, dotted after it. A ring walks
// from stop to stop, starting at that version. Coordinates are percents of the scene.
const HOLDS = [2600, 2600, 2600, 2600, 4200, 3000, 3000];

export function TrailScene({ stops }) {
  const here = stops.findLastIndex((s) => s.done);
  const loop = useLoop(HOLDS, here);
  const { root, i, go } = loop;
  const line = (from, to) => stops.slice(from, to + 1).map((s, n, a) => {
    if (!n) return `M${s.x} ${s.y}`;
    const p = a[n - 1], mid = (p.x + s.x) / 2;
    return `C${mid} ${p.y} ${mid} ${s.y} ${s.x} ${s.y}`;
  }).join('');
  const s = stops[i];
  return (
    <div className="tr p-scene" ref={root} onPointerDown={loop.take} onKeyDown={loop.take}>
      <Land className="tr-stage">
        <div className="tr-say" key={i}>
          <p>{s.when}</p>
          <b>{s.name}</b>
          <span>{s.text}</span>
        </div>
        <svg className="tr-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={line(0, here)} /><path className="tr-ahead" d={line(here, stops.length - 1)} />
        </svg>
        <ol className="tr-stops">
          {stops.map((t, n) => (
            <li key={t.name} style={{ left: `${t.x}%`, top: `${t.y}%` }} data-done={t.done || undefined} data-here={n === here || undefined}>
              <button type="button" aria-pressed={n === i} onClick={() => go(n)}><i /><span>{t.name}</span></button>
            </li>
          ))}
        </ol>
        <span className="tr-light" style={{ left: `${s.x}%`, top: `${s.y}%` }} aria-hidden="true" />
        <PlayButton loop={loop} />
      </Land>
    </div>
  );
}
