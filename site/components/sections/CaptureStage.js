'use client';

import { useEffect, useState } from 'react';
import matrix from '../../content/matrix.json';

// A stage made only of real captures of the browser (recorded by the project's Windows test run, hune/qa-media.ts, docs-matrix):
// one capture per state, a click on the real pixels of a tab, a space dot or the sidebar button switches to the next capture,
// with a crossfade. The hotspots are invisible, have a visible focus ring and an aria label. The page's theme picks the day or night set.
// Without JavaScript, the first capture (day and night) shows.
const BAR = {
  tabs: 'Click a tab, its cross or New tab',
  spaces: 'Click a dot at the bottom of the tab list',
  colour: 'Click a colour in the space card',
};

export function CaptureStage({ step }) {
  const cfg = matrix.steps[step];
  const [cur, setCur] = useState(cfg.start);
  const [night, setNight] = useState(false);

  useEffect(() => {
    const r = document.documentElement;
    const read = () => setNight(r.dataset.theme === 'night');
    read();
    const mo = new MutationObserver(read);
    mo.observe(r, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);

  const theme = night ? 'night' : 'day';
  const names = Object.keys(cfg.states);
  const src = (n) => `/media/m/${theme}-${n}.webp`;
  return (
    <div className="cs" style={{ aspectRatio: `${matrix.w} / ${matrix.h}` }}>
      {names.map((n) => (
        <img key={n} className="cs-img" data-on={n === cur || undefined} src={src(n)} width={matrix.w} height={matrix.h}
          alt={n === cur ? cfg.alt : ''} loading="lazy" decoding="async" />
      ))}
      {cfg.states[cur].hot.map((h, i) => (
        <button key={cur + i} type="button" className="cs-hot" aria-label={h.label}
          style={{ left: `${h.x}%`, top: `${h.y}%`, width: `${h.w}%`, height: `${h.h}%` }} onClick={() => setCur(h.to)} />
      ))}
      <div className="cs-bar">
        {cfg.controls ? (
          <div role="group" aria-label={cfg.controlsLabel}>
            {cfg.controls.map((c) => (
              <button key={c.to} type="button" className={c.swatch ? 'cs-sw' : 'cs-chip'} aria-pressed={cur === c.to}
                aria-label={c.label} title={c.label} style={c.swatch ? { '--c': c.swatch } : undefined} onClick={() => setCur(c.to)}>
                {c.swatch ? null : c.label}
              </button>
            ))}
          </div>
        ) : <span className="cs-hint">{BAR[step]}</span>}
      </div>
    </div>
  );
}
