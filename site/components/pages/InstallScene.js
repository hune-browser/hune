'use client';

import { useEffect, useRef, useState } from 'react';
import { Logo } from '../Logo';
import { Land } from './Land';
import { PlayButton, useLoop } from './useLoop';

// What happens after the download, drawn: the file, the warning Windows shows (its real words), the way through, then Hune.
// Every step can be played by clicking what the drawing shows or its line below.
const STEPS = [
  ['Open the file', 'Hune-setup.exe, in your downloads.'],
  ['More info', 'Windows warns, because the installer is not signed yet.'],
  ['Run anyway', 'The installer opens. It needs no administrator rights.'],
  ['You are in', 'A short tour: day or night, language, import.'],
];
const HOLDS = [2800, 3600, 3400, 4200];

const File = ({ name, kind }) => (
  <><i className="is-ico" data-kind={kind}>{kind === 'hune' && <Logo />}</i><span>{name}</span></>
);

export function InstallScene() {
  const loop = useLoop(HOLDS);
  const { root, i, go, playing } = loop;
  const stage = useRef(null);
  const [at, setAt] = useState(null);

  // The cursor walks to what the step clicks and presses it just before the next one
  useEffect(() => {
    if (!playing) { setAt(null); return undefined; }
    const cue = stage.current.querySelector(`[data-cue="${i}"]`);
    if (!cue) { setAt((a) => a && { ...a, gone: true }); return undefined; }
    const move = setTimeout(() => {
      const o = stage.current.getBoundingClientRect(), r = cue.getBoundingClientRect();
      setAt({ x: r.left - o.left + r.width * 0.55, y: r.top - o.top + r.height * 0.6 });
    }, 700);
    const press = setTimeout(() => setAt((a) => a && { ...a, press: true }), HOLDS[i] - 260);
    return () => { clearTimeout(move); clearTimeout(press); };
  }, [playing, i]);

  const asked = i === 1 || i === 2;
  return (
    <div className="is" ref={root} onPointerDown={loop.take} onKeyDown={loop.take}>
      <Land className="is-stage">
        <div className="is-in" ref={stage} data-step={i} role="group" aria-label="Drawing: opening the installer on Windows">
          <div className="is-files" inert={i !== 0}>
            <p>Downloads</p>
            <button type="button" className="is-file" data-cue="0" onClick={() => go(1)}><File name="Hune-setup.exe" kind="hune" /></button>
            <div className="is-file" aria-hidden="true"><File name="ridge-loop.gpx" kind="a" /></div>
            <div className="is-file" aria-hidden="true"><File name="field-notes.txt" kind="b" /></div>
          </div>

          <div className="is-ask" inert={!asked} data-more={i >= 2 || undefined}>
            <p className="is-ask-h">Windows protected your PC</p>
            <p>Microsoft Defender SmartScreen prevented an unrecognized app from starting. Running this app might put your PC at risk.</p>
            <button type="button" className="is-more" data-cue="1" inert={i !== 1} onClick={() => go(2)}>More info</button>
            <dl>
              <div><dt>App:</dt><dd>Hune-setup.exe</dd></div>
              <div><dt>Publisher:</dt><dd>Unknown publisher</dd></div>
            </dl>
            <div className="is-ask-row">
              <button type="button" className="is-run" data-cue="2" inert={i !== 2} onClick={() => go(3)}>Run anyway</button>
              <button type="button" onClick={() => go(0)}>Don&rsquo;t run</button>
            </div>
          </div>

          <div className="is-hune" aria-hidden="true">
            <div className="is-side"><b /><span /><span /><span /><em><i /><i /><i /></em></div>
            <div className="is-page"><Logo /><p>Welcome to Hune</p><span /></div>
          </div>

          <div className="is-cursor" aria-hidden="true" data-on={at && !at.gone ? '' : undefined} data-press={at?.press || undefined}
            style={at ? { transform: `translate3d(${at.x}px, ${at.y}px, 0)` } : undefined}>
            <i /><svg viewBox="0 0 24 24"><path d="M5 3.2 19.2 11l-6.3 1.7-3.3 5.9z" /></svg>
          </div>
        </div>
        <PlayButton loop={loop} />
      </Land>

      <ol className="is-steps">
        {STEPS.map(([title, text], n) => (
          <li key={title} data-now={n === i || undefined} data-past={n < i || undefined}>
            <button type="button" onClick={() => go(n)} aria-current={n === i ? 'step' : undefined}>
              <span className="is-bar" aria-hidden="true"><i style={{ animationDuration: `${HOLDS[n]}ms` }} data-run={(playing && n === i) || undefined} /></span>
              <b>{title}</b><span>{text}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
