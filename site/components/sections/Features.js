import { features } from '../../content/features';
import { CaptureStage } from './CaptureStage';

// A stage: the small interactive preview with JavaScript, the real capture without it.
function Show({ f }) {
  return (
    <div className="m-stagebox">
      <div className="m-stage-live"><CaptureStage step={f.kind} /></div>
      <div className="m-stage-fallback m-media">
        <img className="m-img-day" src={`/media/m/day-${f.first}.webp`} width="1440" height="900" alt={f.alt} loading="lazy" decoding="async" />
        <img className="m-img-night" src={`/media/m/night-${f.first}.webp`} width="1440" height="900" alt="" loading="lazy" decoding="async" />
      </div>
    </div>
  );
}

// What it looks like: one showcase. On a wide screen the stage pins while the list is scrolled through,
// and the capture of the active feature takes its place (Motion.js). On a phone, with reduced motion or without JS,
// each capture simply sits above its text.
export function Features() {
  return (
    <section className="m-show" id="features" aria-labelledby="features-title" style={{ '--n': features.length }}>
      <div className="m-show-pin">
        <div className="m-show-grid">
          <div className="m-show-side">
            <h2 className="m-title m-show-title" id="features-title">Made for a full day of tabs.</h2>
            <ol className="m-show-list">
              {features.map((f, i) => (
                <li key={f.name} className="m-show-item" data-i={i} data-state={i ? 'after' : 'on'}>
                  <div className="m-show-inline"><Show f={f} /></div>
                  <h3>{f.name}</h3>
                  <div className="m-show-text"><p>{f.text}</p></div>
                  <span className="m-show-bar" aria-hidden="true" />
                </li>
              ))}
            </ol>
            <p className="m-note m-show-note">Real captures of the browser, recorded by the project’s Windows test run. Click to try: the pages in them are test pages.</p>
          </div>
          <div className="m-show-stage">
            {features.map((f, i) => (
              <div key={f.name} className="m-show-shot" data-state={i ? 'after' : 'on'}>
                <Show f={f} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
