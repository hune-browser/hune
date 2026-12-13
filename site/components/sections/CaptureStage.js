'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import matrix from '../../content/matrix.json';

// A stage made only of real captures of the browser (recorded by the project's Windows test run, hune/qa-media.ts, docs-matrix):
// one capture per state, a click on the real pixels of a tab, a space dot or the sidebar button switches to the next capture,
// with a crossfade. The hotspots are invisible, have a visible focus ring and an aria label. The page's theme picks the day or night set.
// Without JavaScript, the first capture (day and night) shows.
// By default the stage loops a real recording of the browser (public/media/loops/<theme>-<step>, docs-video): the same window,
// size, pages and address as the captures, so the loop and the captures stack in one box at the same scale. Each loop starts and
// ends on the stage's first capture. Any click fades the recording out and the captures take over; "Replay" or 12 s without a
// click brings the loop back from its start. The loop only plays while the stage is on screen, and never with reduced motion.
const IDLE = 12000;
const BAR = {
  tabs: 'Click a tab, its cross or New tab',
  spaces: 'Click a dot at the bottom of the tab list',
  colour: 'Click a colour in the space card',
};

export function CaptureStage({ step }) {
  const cfg = matrix.steps[step];
  const [cur, setCur] = useState(cfg.start);
  const [night, setNight] = useState(false);
  const [still, setStill] = useState(false);
  const [seen, setSeen] = useState(false);
  const [calm, setCalm] = useState(false);
  const box = useRef(null);
  const vid = useRef(null);
  const idle = useRef(0);

  useEffect(() => {
    const r = document.documentElement;
    const read = () => setNight(r.dataset.theme === 'night');
    read();
    const mo = new MutationObserver(read);
    mo.observe(r, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => setCalm(q.matches);
    read();
    q.addEventListener('change', read);
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    io.observe(box.current);
    return () => { q.removeEventListener('change', read); io.disconnect(); clearTimeout(idle.current); };
  }, []);

  const loop = !still;
  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    v.muted = true;
    if (loop && seen && !calm) v.play().catch(() => {});
    else v.pause();
  }, [loop, seen, calm, night]);

  const back = useCallback(() => {
    clearTimeout(idle.current);
    setStill(false);
    setCur(cfg.start);
    if (vid.current) vid.current.currentTime = 0;
  }, [cfg.start]);

  const go = (to) => {
    setCur(to);
    setStill(true);
    clearTimeout(idle.current);
    idle.current = setTimeout(back, IDLE);
  };

  const theme = night ? 'night' : 'day';
  const names = Object.keys(cfg.states);
  const src = (n) => `/media/m/${theme}-${n}.webp`;
  return (
    <div className="cs" ref={box} style={{ aspectRatio: `${matrix.w} / ${matrix.h}` }}>
      {names.map((n) => (
        <img key={n} className="cs-img" data-on={n === cur || undefined} src={src(n)} width={matrix.w} height={matrix.h}
          alt={n === cur ? cfg.alt : ''} loading="lazy" decoding="async" />
      ))}
      <video key={theme} ref={vid} className="cs-vid" data-on={loop || undefined} muted loop playsInline preload="metadata" aria-hidden="true"
        tabIndex={-1} poster={`/media/loops/${theme}-${step}.webp`} width={matrix.w} height={matrix.h}>
        <source src={`/media/loops/${theme}-${step}.webm`} type="video/webm" />
        <source src={`/media/loops/${theme}-${step}.mp4`} type="video/mp4" />
      </video>
      {still && <button type="button" className="cs-replay" onClick={back}>Replay</button>}
      {cfg.states[cur].hot.map((h, i) => (
        <button key={cur + i} type="button" className="cs-hot" aria-label={h.label}
          style={{ left: `${h.x}%`, top: `${h.y}%`, width: `${h.w}%`, height: `${h.h}%` }} onClick={() => go(h.to)} />
      ))}
      <div className="cs-bar">
        {cfg.controls ? (
          <div role="group" aria-label={cfg.controlsLabel}>
            {cfg.controls.map((c) => (
              <button key={c.to} type="button" className={c.swatch ? 'cs-sw' : 'cs-chip'} aria-pressed={cur === c.to}
                aria-label={c.label} title={c.label} style={c.swatch ? { '--c': c.swatch } : undefined} onClick={() => go(c.to)}>
                {c.swatch ? null : c.label}
              </button>
            ))}
          </div>
        ) : <span className="cs-hint">{BAR[step]}</span>}
      </div>
    </div>
  );
}
