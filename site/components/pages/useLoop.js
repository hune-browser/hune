'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// A drawn scene that plays its steps by itself while it is in view, as the home page's preview does: a click, a tap or a key
// takes over at once, and the steps go on from there after QUIET ms without one. Reduced motion: it never plays by itself.
const QUIET = 3500;

export function useLoop(holds, start = 0) {
  const root = useRef(null);
  const [i, setI] = useState(start);
  const [mode, setMode] = useState('on');
  const [seen, setSeen] = useState(false);
  const [calm, setCalm] = useState(true);
  const quiet = useRef(0);

  useEffect(() => {
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => setCalm(q.matches);
    read();
    q.addEventListener('change', read);
    let inView = false;
    const see = () => setSeen(inView && !document.hidden);
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; see(); }, { threshold: 0.35 });
    io.observe(root.current.querySelector('.p-land') || root.current);
    document.addEventListener('visibilitychange', see);
    return () => { io.disconnect(); q.removeEventListener('change', read); document.removeEventListener('visibilitychange', see); clearTimeout(quiet.current); };
  }, []);

  const playing = mode === 'on' && seen && !calm;
  useEffect(() => {
    if (!playing) return undefined;
    const t = setTimeout(() => setI((i + 1) % holds.length), holds[i]);
    return () => clearTimeout(t);
  }, [playing, i, holds]);

  const take = useCallback(() => {
    clearTimeout(quiet.current);
    setMode((m) => (m === 'paused' ? m : 'off'));
    // It waits while the keyboard is still in the scene
    quiet.current = setTimeout(function again() {
      if (root.current?.querySelector(':focus-visible')) { quiet.current = setTimeout(again, QUIET); return; }
      setMode((m) => (m === 'off' ? 'on' : m));
    }, QUIET);
  }, []);
  const go = useCallback((n) => { take(); setI(n); }, [take]);
  const toggle = useCallback(() => { clearTimeout(quiet.current); setMode((m) => (m === 'on' ? 'paused' : 'on')); }, []);

  return { root, i, go, take, toggle, playing, calm, on: mode === 'on' };
}

export function PlayButton({ loop }) {
  if (loop.calm) return null;
  const label = loop.on ? 'Pause' : 'Play';
  return (
    <button type="button" className="p-play" onClick={loop.toggle} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={loop.on ? 'M9 6.5v11M15 6.5v11' : 'M8.5 6v12l9.5-6z'} /></svg>
    </button>
  );
}
