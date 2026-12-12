'use client';

import { useEffect, useRef } from 'react';

// Short clips of the real browser (frames recorded by the project's Windows test run, hune/qa-media.ts), day and night versions.
// Muted, looped, played only while on screen, and not at all under reduced motion (the poster stays). Each one is captioned.
const clips = [
  ['spaces', 'Spaces', 'Switching space: the sidebar and the page frame take the space’s colour.'],
  ['folders', 'Folders', 'Folding a folder of two tabs, then opening it again.'],
  ['compact', 'Compact mode', 'The tab list and top bar hide and the page takes the whole window.'],
  ['icons', 'Icons only', 'The tab list folds to a narrow column of icons and back.'],
];

export function Clips() {
  const root = useRef(null);
  useEffect(() => {
    const vids = [...root.current.querySelectorAll('video')];
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting && e.target.offsetParent) e.target.play().catch(() => {});
      else e.target.pause();
    }), { threshold: 0.4 });
    vids.forEach((v) => io.observe(v));
    return () => io.disconnect();
  }, []);
  return (
    <section className="m-clips m-wrap" id="clips" aria-labelledby="clips-title" ref={root}>
      <p className="m-kicker">In the real browser</p>
      <h2 className="m-title" id="clips-title">Not a mock-up.</h2>
      <p className="m-lede">Short clips of Hune running on Windows, in day and night. The pages inside are test pages.</p>
      <div className="m-clips-grid">
        {clips.map(([id, name, cap]) => (
          <figure key={id} className="m-clip">
            <div className="m-media">
              {['day', 'night'].map((t) => (
                <video key={t} className={t === 'day' ? 'm-img-day' : 'm-img-night'} src={`/media/${id}-${t}.mp4`} poster={`/media/${id}-${t}-poster.webp`}
                  muted loop playsInline preload="none" width="1280" height="800" aria-label={`${name}: ${cap}`} />
              ))}
            </div>
            <figcaption><b>{name}.</b> {cap}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
