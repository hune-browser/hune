'use client';

import { Land } from './Land';
import { PlayButton, useLoop } from './useLoop';

// What a copy of Hune is made of: three plates, one lifted at a time. Bottom to top, as they are stacked in a build.
const HOLDS = [4000, 4000, 4000];

export function LayersScene({ layers }) {
  const loop = useLoop(HOLDS);
  const { root, i, go } = loop;
  return (
    <div className="ly" ref={root} onPointerDown={loop.take} onKeyDown={loop.take}>
      <Land className="ly-stage">
        <svg viewBox="0 0 420 300" aria-hidden="true">
          {layers.map((l, n) => (
            <g key={l.name} data-n={n} data-on={n === i || undefined} style={{ '--n': n }} onClick={() => go(n)}>
              <path className="ly-side" d="M50 200 210 280 370 200v16L210 296 50 216z" />
              <path className="ly-top" d="M210 120 370 200 210 280 50 200z" />
              {n === 2 && <path className="ly-mark" d="M150 194c22-16 42-8 60 2s38 14 60 0M172 212c16-10 30-6 44 0s28 8 44 0" />}
            </g>
          ))}
        </svg>
        <PlayButton loop={loop} />
      </Land>
      <ol>
        {[...layers].map((l, n) => [l, n]).reverse().map(([l, n]) => (
          <li key={l.name}><button type="button" aria-pressed={n === i} onClick={() => go(n)}><b>{l.name}</b><span>{l.text}</span></button></li>
        ))}
      </ol>
    </div>
  );
}
