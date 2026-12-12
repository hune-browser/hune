'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import './replica.css';

// A live replica of Hune's window, drawn in HTML and CSS from the real theme values (gecko/hune/chrome/theme/frame.css):
// change a space's colour, flip day and night, fold a folder, drag the sidebar to icons only, open the site panel and its
// shield switch, zoom, open the launcher. It is a preview built for this page, not the browser: nothing is measured or
// sent, and the numbers in the site panel are made up. The real captures are in the stage's fallback (no JavaScript).

const SWATCHES = [['Orange', 24], ['Rose', 345], ['Sage', 85], ['Blue', 215], ['Violet', 262], ['Sand', 38]];
const hsl = (h, l = 52) => `hsl(${h} 52% ${l}%)`;

const SPACES = [
  { name: 'Personal', hue: 24, tabs: ['Field notes', 'Tide table'], folder: ['Reading', ['Reading list', 'Recipes']], text: 'The ridge held its line all morning. By the afternoon the crest had slid toward the east, and the shadow on the lee side was a shade deeper.' },
  { name: 'Work', hue: 215, tabs: ['Roadmap', 'Inbox'], folder: ['Design', ['Brand sheet', 'Tokens']], text: 'Three small fixes before the big one. Each has its own tab, and none of them shows up in the other space.' },
  { name: 'Studies', hue: 85, tabs: ['Lecture 4', 'Notes'], folder: ['Sources', ['Paper 1', 'Paper 2']], text: 'Saltation, creep, suspension: three ways a grain travels. These notes live in their own space.' },
];

const STEPS = [
  { panel: 'colour', night: false, icons: false, folder: true, zoom: 100 },
  { panel: null, night: true, icons: false, folder: true, zoom: 100 },
  { panel: null, night: false, icons: false, folder: false, zoom: 100 },
  { panel: null, night: false, icons: true, folder: true, zoom: 100 },
  { panel: 'site', night: false, icons: false, folder: true, zoom: 100 },
  { panel: 'zoom', night: false, icons: false, folder: true, zoom: 125 },
  { panel: 'launcher', night: false, icons: false, folder: true, zoom: 100 },
];

const I = {
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  reload: <path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3" />,
  side: <><rect x="2.5" y="3" width="11" height="10" rx="2.5" /><path d="M6.5 3v10" /></>,
  shield: <path d="M8 2l5 1.8v3.9c0 3-2.2 5-5 6.3-2.8-1.3-5-3.3-5-6.3V3.8z" />,
  star: <path d="M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z" />,
  zoom: <><circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5" /></>,
  chevron: <path d="M4 6l4 4 4-4" />,
  globe: <><circle cx="8" cy="8" r="5.5" /><path d="M2.5 8h11M8 2.5c2 2 2 9 0 11M8 2.5c-2 2-2 9 0 11" /></>,
  folder: <path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h2.4l1.4 1.5H12a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 12 12.5H4A1.5 1.5 0 0 1 2.5 11z" />,
  sun: <><circle cx="8" cy="8" r="2.8" /><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" /></>,
  moon: <path d="M13 9.4A5.5 5.5 0 0 1 6.6 3 5.5 5.5 0 1 0 13 9.4z" />,
  lock: <><rect x="3.5" y="7" width="9" height="6.5" rx="2" /><path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" /></>,
  arrow: <path d="M3 8h10M9 4l4 4-4 4" />,
  trash: <path d="M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.5 8h5l.5-8" />,
  sliders: <path d="M3 5h6M11.5 5H13M3 11h1.5M7 11h6M9 3.5v3M6 9.5v3" />,
};
const Ico = ({ n, s = 16 }) => (
  <svg viewBox="0 0 16 16" width={s} height={s} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{I[n]}</svg>
);

export function Replica() {
  const [space, setSpace] = useState(0);
  const [hues, setHues] = useState(SPACES.map((s) => s.hue));
  const [night, setNight] = useState(false);
  const [icons, setIcons] = useState(false);
  const [folder, setFolder] = useState(true);
  const [tab, setTab] = useState(0);
  const [panel, setPanel] = useState(null);
  const [zoom, setZoom] = useState(100);
  const [shield, setShield] = useState(true);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const root = useRef(null);
  const drag = useRef(null);
  const [live, setLive] = useState('');

  const s = SPACES[space];
  const hue = hues[space];
  const names = [...s.tabs, ...s.folder[1]];

  const apply = useCallback((i) => {
    const st = STEPS[i];
    if (!st) return;
    setPanel(st.panel); setNight(st.night); setIcons(st.icons); setFolder(st.folder); setZoom(st.zoom);
  }, []);

  useEffect(() => {
    const on = (e) => apply(e.detail);
    addEventListener('hune-demo-step', on);
    if (matchMedia('(max-width: 640px)').matches) setIcons(true);
    if (document.documentElement.dataset.theme === 'night') setNight(true);
    return () => removeEventListener('hune-demo-step', on);
  }, [apply]);

  useEffect(() => {
    if (!panel) return;
    const key = (e) => { if (e.key === 'Escape') { setPanel(null); root.current?.querySelector('[data-return]')?.focus(); } };
    const click = (e) => { if (!e.target.closest('[data-pop], [data-opener]')) setPanel(null); };
    addEventListener('keydown', key);
    addEventListener('pointerdown', click);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', click); };
  }, [panel]);

  const toggle = (p) => setPanel((cur) => (cur === p ? null : p));
  const pick = (i) => { setTab(i); setPanel(null); };
  const goSpace = (i) => { setSpace(i); setTab(0); setLive(`${SPACES[i].name} space`); };

  // The sidebar edge: drag to fold to icons only (under 110 px), or back out; Enter and the arrows do the same
  const onDown = (e) => {
    drag.current = { x: e.clientX, w: icons ? 46 : 192, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const w = Math.max(46, Math.min(260, d.w + e.clientX - d.x));
    d.moved = true;
    root.current.style.setProperty('--side', `${w}px`);
    root.current.dataset.dragging = 'true';
    setIcons(w < 110);
  };
  const onUp = () => {
    drag.current = null;
    if (root.current) { root.current.style.removeProperty('--side'); delete root.current.dataset.dragging; }
  };
  const onGripKey = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); setIcons(true); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); setIcons(false); }
  };

  const filtered = names.filter((n) => n.toLowerCase().includes(q.trim().toLowerCase()));
  const Tab = ({ n, i }) => (
    <button type="button" className="rp-tab" aria-current={tab === i ? 'true' : undefined} title={n} onClick={() => pick(i)}>
      <span className="rp-fav"><Ico n="globe" s={14} /></span>
      <span className="rp-lbl">{n}</span>
    </button>
  );

  return (
    <div
      className="rp"
      ref={root}
      data-mode={night ? 'night' : 'day'}
      data-icons={icons || undefined}
      style={{ '--g1': hsl(hue, night ? 58 : 60), '--g2': hsl((hue + 28) % 360, night ? 50 : 70), '--z': zoom / 100 }}
    >
      <div className="rp-win" role="group" aria-label="Preview of the Hune window">
        <div className="rp-top">
          <button type="button" className="rp-ib" aria-label={icons ? 'Show the sidebar in full' : 'Fold the sidebar to icons'} aria-pressed={icons} onClick={() => setIcons(!icons)}><Ico n="side" /></button>
          <button type="button" className="rp-ib rp-hide-s" aria-label="Reload (preview)" onClick={() => setLive('Reloaded')}><Ico n="reload" /></button>
          <div className="rp-url">
            <button type="button" className="rp-ib rp-shield" data-opener data-return aria-expanded={panel === 'site'} aria-label="Site information and protection" onClick={() => toggle('site')} data-off={!shield || undefined}><Ico n="shield" /></button>
            <span className="rp-host">hunebrowser.app<span> / {names[tab].toLowerCase().replace(/ /g, '-')}</span></span>
            {zoom !== 100 && <button type="button" className="rp-zpill" onClick={() => setZoom(100)} title="Reset zoom">{zoom}%</button>}
            <button type="button" className="rp-ib rp-hide-s" data-opener aria-expanded={panel === 'zoom'} aria-label="Zoom" onClick={() => toggle('zoom')}><Ico n="zoom" /></button>
            <button type="button" className="rp-ib" aria-label="Bookmark (preview)"><Ico n="star" /></button>
          </div>
          <button type="button" className="rp-ib" aria-pressed={night} aria-label={night ? 'Switch to day' : 'Switch to night'} onClick={() => setNight(!night)}><Ico n={night ? 'moon' : 'sun'} /></button>
          <span className="rp-ctl rp-hide-s" aria-hidden="true"><i /><i /><i /></span>
        </div>

        <div className="rp-main">
          <div className="rp-side">
            <button type="button" className="rp-new" data-opener onClick={() => toggle('launcher')} aria-expanded={panel === 'launcher'}>
              <Ico n="plus" /><span className="rp-lbl">New tab</span>
            </button>
            <div className="rp-tabs">
              {s.tabs.map((n, i) => <Tab key={n} n={n} i={i} />)}
              <button type="button" className="rp-fold" aria-expanded={folder} onClick={() => setFolder(!folder)} title={s.folder[0]}>
                <span className="rp-fav"><Ico n="folder" s={14} /></span>
                <span className="rp-lbl">{s.folder[0]}</span>
                <span className="rp-chev"><Ico n="chevron" s={14} /></span>
              </button>
              {folder && (
                <div className="rp-sub">
                  {s.folder[1].map((n, i) => <Tab key={n} n={n} i={s.tabs.length + i} />)}
                </div>
              )}
            </div>
            <div className="rp-spaces" role="group" aria-label="Spaces">
              <span className="rp-sname rp-lbl">{s.name}</span>
              {SPACES.map((p, i) => (
                <button key={p.name} type="button" className="rp-dot" aria-pressed={space === i} aria-label={`${p.name} space`} title={p.name} style={{ '--c': hsl(hues[i]) }} onClick={() => goSpace(i)} />
              ))}
              <button type="button" className="rp-ib rp-pal" data-opener aria-expanded={panel === 'colour'} aria-label={`Colour of the ${s.name} space`} title="Colour" onClick={() => toggle('colour')}><Ico n="sliders" /></button>
            </div>
            <div
              className="rp-grip" role="separator" tabIndex={0} aria-orientation="vertical"
              aria-label="Sidebar edge: drag or use the arrow keys to fold to icons"
              aria-valuenow={icons ? 0 : 1} aria-valuemin={0} aria-valuemax={1}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              onDoubleClick={() => setIcons(!icons)} onKeyDown={onGripKey}
            />
          </div>
          <div className="rp-card">
            <div className="rp-page">
              <p className="rp-k">{s.name}</p>
              <h3>{names[tab]}</h3>
              <p>{s.text}</p>
              <div className="rp-cards"><b>Dawn<small>Cold, still</small></b><b>Noon<small>Bright, dry</small></b><b>Dusk<small>Wind from the west</small></b></div>
            </div>
          </div>
        </div>

        {panel === 'site' && (
          <div className="rp-pop rp-site" data-pop role="dialog" aria-label="Site information">
            <p className="rp-host2">hunebrowser.app</p>
            <div className="rp-row"><Ico n="lock" /><span>Connection secure</span><Ico n="arrow" s={14} /></div>
            <div className="rp-row rp-tr" data-off={!shield || undefined}>
              <b>{shield ? 2 : 0}</b><span>trackers blocked</span>
              {shield && <button type="button" className="rp-pillb" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide' : 'Show all'}</button>}
            </div>
            {shield && all && <ul className="rp-list"><li>Tracking content</li><li>Cross-site cookie</li></ul>}
            <label className="rp-row rp-sw">
              <span>Tracking protection is {shield ? 'on' : 'off'}</span>
              <input type="checkbox" role="switch" checked={shield} onChange={(e) => { setShield(e.target.checked); setLive(`Tracking protection ${e.target.checked ? 'on' : 'off'}`); }} />
              <i aria-hidden="true" />
            </label>
            <div className="rp-row rp-dim"><Ico n="trash" /><span>Clear cookies and site data</span></div>
            <p className="rp-fine">Preview: the figures here are made up.</p>
          </div>
        )}
        {panel === 'zoom' && (
          <div className="rp-pop rp-zoom" data-pop role="dialog" aria-label="Zoom">
            <button type="button" className="rp-ib" aria-label="Zoom out" onClick={() => setZoom(Math.max(50, zoom - 25))}>−</button>
            <button type="button" className="rp-zval" onClick={() => setZoom(100)} title="Reset to 100%">{zoom}%</button>
            <button type="button" className="rp-ib" aria-label="Zoom in" onClick={() => setZoom(Math.min(200, zoom + 25))}>+</button>
          </div>
        )}
        {panel === 'colour' && (
          <div className="rp-pop rp-col" data-pop role="dialog" aria-label={`Colour of the ${s.name} space`}>
            <p className="rp-host2">{s.name} space</p>
            <div className="rp-sw6">
              {SWATCHES.map(([n, h]) => (
                <button key={n} type="button" className="rp-swatch" aria-pressed={hue === h} aria-label={n} title={n} style={{ '--c': hsl(h) }} onClick={() => setHues(hues.map((v, k) => (k === space ? h : v)))} />
              ))}
            </div>
            <label className="rp-hue">
              <span>Hue</span>
              <input type="range" min="0" max="359" value={hue} onChange={(e) => setHues(hues.map((v, k) => (k === space ? +e.target.value : v)))} />
            </label>
          </div>
        )}
        {panel === 'launcher' && (
          <div className="rp-launch" data-pop role="dialog" aria-label="Launcher">
            <input autoFocus className="rp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or enter address" aria-label="Search or enter address"
              onKeyDown={(e) => { if (e.key === 'Enter' && filtered[0]) { pick(names.indexOf(filtered[0])); setQ(''); } }} />
            <ul>
              {filtered.map((n) => <li key={n}><button type="button" onClick={() => { pick(names.indexOf(n)); setQ(''); }}><Ico n="globe" />{n}</button></li>)}
              {q.trim() && <li><button type="button" onClick={() => { setPanel(null); setQ(''); }}><Ico n="zoom" />Search the web for “{q.trim()}”</button></li>}
            </ul>
          </div>
        )}
      </div>
      <p className="rp-note m-note">A live preview drawn for this page, not the real browser. Tabs, figures and pages are made up.</p>
      <p className="sr-only" role="status" aria-live="polite">{live}</p>
    </div>
  );
}
