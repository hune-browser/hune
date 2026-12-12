'use client';

import { useEffect, useRef, useState } from 'react';

// Copies a link (this page, or one of its sections) or a citation. Says "Copied" to sight and to screen readers.
export function CopyButton({ hash, text, label, children, className = 'b-copy' }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    const value = text ?? `${location.origin}${location.pathname}${hash ? `#${hash}` : ''}`;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    if (hash) history.replaceState(null, '', `#${hash}`);
    setDone(true);
    setTimeout(() => setDone(false), 1600);
  };
  return (
    <button type="button" className={className} onClick={copy} aria-label={label} data-done={done ? '' : undefined}>
      {children}
      <span className="b-copy-state" aria-live="polite">{done ? 'Copied' : ''}</span>
    </button>
  );
}

// A thin bar along the top that fills as the article is read
export function ReadingProgress({ target = '.b-post' }) {
  const bar = useRef(null);
  useEffect(() => {
    const el = document.querySelector(target);
    if (!el || !bar.current) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const total = r.height - innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1;
      bar.current.style.transform = `scaleX(${p})`;
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return () => { removeEventListener('scroll', queue); removeEventListener('resize', queue); cancelAnimationFrame(frame); };
  }, [target]);
  return <div className="b-progress" aria-hidden="true"><div ref={bar} /></div>;
}
