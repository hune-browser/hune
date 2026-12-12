'use client';

import { features } from '../../content/features';
import { Replica } from './Replica';

// What it looks like, as a live try-it: the list on the left (the same showcase as before), the replica of the window on the right.
// On a wide screen the stage stays pinned while the list is scrolled through, and each step sets the replica to show its feature
// (Motion.js sends `hune-demo-step`); a click on a step does the same on a phone, and the replica can be used freely at any time.
// Without JavaScript, the stage shows a real capture of the browser, day and night.
export function Features() {
  const step = (i) => {
    if (matchMedia('(min-width: 900px) and (prefers-reduced-motion: no-preference)').matches) return;
    dispatchEvent(new CustomEvent('hune-demo-step', { detail: i }));
  };
  return (
    <section className="m-show" id="features" aria-labelledby="features-title" style={{ '--n': features.length }}>
      <div className="m-show-pin">
        <div className="m-show-grid">
          <div className="m-show-side">
            <h2 className="m-title m-show-title" id="features-title">Try the window.</h2>
            <ol className="m-show-list">
              {features.map((f, i) => (
                <li key={f.name} className="m-show-item" data-i={i} data-state={i ? 'after' : 'on'} onClick={() => step(i)}>
                  <h3>{f.name}</h3>
                  <div className="m-show-text"><p>{f.text}</p></div>
                  <span className="m-show-bar" aria-hidden="true" />
                </li>
              ))}
            </ol>
          </div>
          <div className="m-show-stage m-demo-stage">
            <div className="m-demo">
              <div className="m-demo-live"><Replica /></div>
              <div className="m-demo-fallback m-media">
                <img className="m-img-day" src="/media/window-day.webp" width="1600" height="1000" alt="A real capture of the Hune window in day mode: the tab list on the left, the new tab page on the right." loading="lazy" decoding="async" />
                <img className="m-img-night" src="/media/window-night.webp" width="1600" height="1000" alt="" loading="lazy" decoding="async" />
                <p className="m-note">A real capture of the browser (v1 candidate). With JavaScript on, this is a live preview you can try.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
