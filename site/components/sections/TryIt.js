'use client';

import { useState } from 'react';

// A small try-it on the real capture of the window (public/media/window-*.webp, from the project's Windows test run):
// the colour of the space (the sidebar's tint), day or night, and the site panel with its protection switch.
// Only those three are drawn over the capture, and the panel says its figures are made up. Without JavaScript, the capture alone shows.
const SWATCHES = [['Orange', '#E0763A'], ['Rose', '#C9677F'], ['Sage', '#7C9058'], ['Blue', '#4F78B4'], ['Violet', '#7A66C2']];

export function TryIt() {
  const [colour, setColour] = useState(0);
  const [night, setNight] = useState(false);
  const [panel, setPanel] = useState(false);
  const [on, setOn] = useState(true);

  return (
    <section className="m-try m-wrap" id="try" aria-labelledby="try-title">
      <p className="m-kicker">Try it</p>
      <h2 className="m-title" id="try-title">Pick a colour. Open the shield.</h2>
      <div className="t-stage" data-mode={night ? 'night' : 'day'}>
        <img className="t-day" src="/media/window-day.webp" width="1600" height="1000" alt="A real capture of the Hune window in day mode: the tab list on the left, a page on the right." loading="lazy" decoding="async" />
        <img className="t-night" src="/media/window-night.webp" width="1600" height="1000" alt="" loading="lazy" decoding="async" />
        <span className="t-tint" aria-hidden="true" style={{ '--t': SWATCHES[colour][1] }} />
        {panel && (
          <div className="t-panel" role="dialog" aria-label="Site panel">
            <p>hunebrowser.app</p>
            <div className="t-row"><span>Connection secure</span></div>
            <div className="t-row"><b>{on ? 2 : 0}</b><span>trackers blocked</span></div>
            <label className="t-row t-sw">
              <span>Tracking protection is {on ? 'on' : 'off'}</span>
              <input type="checkbox" role="switch" checked={on} onChange={(e) => setOn(e.target.checked)} />
              <i aria-hidden="true" />
            </label>
            <p className="t-fine">Preview: the figures are made up.</p>
          </div>
        )}
      </div>
      <div className="t-ctrls t-js">
        <div className="t-sws" role="group" aria-label="Space colour">
          {SWATCHES.map(([n, c], i) => (
            <button key={n} type="button" className="t-swatch" style={{ '--c': c }} aria-label={n} title={n} aria-pressed={colour === i} onClick={() => setColour(i)} />
          ))}
        </div>
        <button type="button" className="t-btn" aria-pressed={night} onClick={() => setNight(!night)}>Night</button>
        <button type="button" className="t-btn" aria-expanded={panel} onClick={() => setPanel(!panel)}>Site panel</button>
      </div>
      <p className="m-note" style={{ marginTop: 14 }}>A real capture of the browser, with three controls drawn over it for this page.</p>
    </section>
  );
}
