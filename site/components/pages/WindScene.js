'use client';

import { Land } from './Land';
import { PlayButton, useLoop } from './useLoop';

// What leaves the computer and what does not, three views of the same drawing: a gust per connection, from the computer to
// the server it reaches. The lines below are the same, and the page lists each one in words.
const HOLDS = [4200, 5200, 5200];
const HOME = { x: 27, y: 50 };

export function WindScene({ views }) {
  const loop = useLoop(HOLDS);
  const { root, i, go, playing } = loop;
  return (
    <div className="wd" ref={root} onPointerDown={loop.take} onKeyDown={loop.take}>
      <Land className="wd-stage">
        <div className="wd-pc" data-calm={i === 0 || undefined}>
          <p>Your computer</p>
          <ul>{views[0].links.map((t, n) => <li key={t} style={{ '--n': n }}>{t}</li>)}</ul>
        </div>
        {views.slice(1).map((v, k) => (
          <div key={v.name} className="wd-view" data-on={i === k + 1 || undefined} aria-hidden={i !== k + 1}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {v.links.map(([what], n) => {
                const y = ((n + 0.5) / v.links.length) * 84 + 8;
                return <path key={what} pathLength="1" style={{ '--n': n }} d={`M${HOME.x} ${HOME.y}C46 ${HOME.y} 44 ${y} 61 ${y}`} />;
              })}
            </svg>
            <ul>
              {v.links.map(([what, who], n) => <li key={what} style={{ '--n': n, top: `${((n + 0.5) / v.links.length) * 84 + 8}%` }}><b>{what}</b><span>{who}</span></li>)}
            </ul>
          </div>
        ))}
        <PlayButton loop={loop} />
      </Land>
      <ol className="p-steps">
        {views.map((v, n) => (
          <li key={v.name}>
            <button type="button" onClick={() => go(n)} aria-pressed={n === i}>
              <span className="p-bar" aria-hidden="true"><i style={{ animationDuration: `${HOLDS[n]}ms` }} data-run={(playing && n === i) || undefined} /></span>
              <b>{v.name}</b><span>{v.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
