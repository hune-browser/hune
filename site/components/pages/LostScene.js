'use client';

import { Land } from './Land';

// Steps over a dune that stop in the middle of nowhere. The sun, or the moon, is the site's day and night switch.
const STEPS = Array.from({ length: 15 }, (_, n) => { const t = n / 14; return { x: 8 + t * 54, y: 90 - t * 30 - Math.sin(t * 3.1) * 7, s: 1 - t * 0.55, side: n % 2 ? 1 : -1 }; });

export function LostScene({ children }) {
  const flip = () => {
    const r = document.documentElement, next = r.dataset.theme === 'night' ? 'day' : 'night';
    r.dataset.theme = next;
    try { localStorage.setItem('hune-theme', next); } catch {}
  };
  return (
    <Land className="lost p-scene">
      {STEPS.map(({ x, y, s, side }, n) => <i key={n} className="lost-step" style={{ left: `${x}%`, top: `calc(${y}% + ${side * s * 7}px)`, '--s': s, '--n': n }} aria-hidden="true" />)}
      <button type="button" className="lost-orb" onClick={flip} aria-label="Switch between day and night" />
      {children}
    </Land>
  );
}
