'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { captions, COLORS, SPACE_ICONS } from '../../content/demo';
import { createLoop } from '../demo/loop';
import { Page } from '../demo/Pages';
import { initial, MAX_TABS, reduce, slotOf, suggest } from '../demo/state';

// The live preview: Hune's window drawn in HTML, CSS and SVG with the browser's own colours and sizes. Left alone, a cursor
// tours it (demo/loop.js) from the moment it comes into view; a click, a tap or a key takes over at once, and the tour comes
// back after QUIET ms without one, from the state they left it in. With reduced motion the scenes still follow each other, with no cursor and no travel. Without JavaScript the window simply shows, still.
const QUIET = 3500;
const HOLD = 700;

const Icon = ({ d, className }) => <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const I = {
  side: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM9.5 5v14',
  reload: 'M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4',
  shield: 'M12 3.5 19 6v5.5c0 4.3-2.9 7.4-7 9-4.1-1.6-7-4.7-7-9V6zM9 12l2.2 2.2L15.2 10',
  plus: 'M12 5v14M5 12h14',
  close: 'm7 7 10 10M17 7 7 17',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  zed: 'M5.5 6h7l-7 8h7M15 13h4l-4 5h4',
  menu: 'M5 7.5h14M5 12h14M5 16.5h14',
  compact: 'M4 5.5h16v13H4zM8.5 12h7M12.5 9l3 3-3 3',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
  play: 'M8.5 6v12l9.5-6z',
  pause: 'M9 6.5v11M15 6.5v11',
  arrow: 'M5 12h13M13 7l5 5-5 5',
};

// The page area keeps the page that leaves for the length of the change, so one slides over the other
function PageStack({ id, tab, dir }) {
  const [layers, setLayers] = useState([{ id, tab, dir: null }]);
  const top = layers[layers.length - 1];
  if (top.id !== id) setLayers([{ ...top, out: dir }, { id, tab, dir }]);
  return layers.map((l) => (
    <div key={l.id} className="lp" data-in={l.dir || undefined} data-out={l.out} aria-hidden={l.out ? true : undefined}
      onAnimationEnd={(e) => { if (e.target === e.currentTarget && !l.out) setLayers((x) => x.slice(-1)); }}>
      <div className="lp-in"><Page tab={l.tab} /></div>
    </div>
  ));
}

// A number whose digits roll up to their value, the last one last
function Roll({ n }) {
  const [v, setV] = useState(0);
  useEffect(() => { const t = setTimeout(() => setV(n), 140); return () => clearTimeout(t); }, [n]);
  return (
    <span className="ld-roll" aria-hidden="true">
      {String(n).split('').map((_, i, all) => {
        const digit = Number(String(v).padStart(all.length, '0')[i]);
        return <span key={i} style={{ '--d': digit, '--k': i }}><i>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => <b key={x}>{x}</b>)}</i></span>;
      })}
    </span>
  );
}

export function LiveDemo() {
  const [s, send] = useReducer(reduce, undefined, initial);
  const [siteNight, setSiteNight] = useState(false);
  const [tour, setTour] = useState('idle'); // idle | on | off (the visitor has it) | paused (by its button)
  const root = useRef(null), stage = useRef(null), cursor = useRef(null), field = useRef(null), win = useRef(null);
  const loop = useRef(null), drag = useRef(null), quiet = useRef(0), settle = useRef(0), seen = useRef(null), byKey = useRef(false);
  const now = useRef({});
  const night = s.mode ? s.mode === 'night' : siteNight;
  now.current = { ...now.current, s, night, siteNight, tour };

  const sp = s.spaces[s.space];
  const cur = sp.tabs.find((t) => t.id === sp.cur) || null;
  const editing = s.typed !== null;
  const options = useMemo(() => (editing ? suggest(s) : []), [s, editing]);

  // Day to night: the new look opens as a circle from the sun or the moon, over a still copy of the old one
  const toggleNight = useCallback(() => {
    const { night: was, siteNight: site, calm: still } = now.current;
    const next = was ? 'day' : 'night';
    const mode = (next === 'night') === site ? null : next;
    const el = stage.current;
    if (still || !el.animate) return send({ type: 'mode', mode });
    el.parentNode.querySelectorAll('.ld-ghost').forEach((g) => g.remove());
    const ghost = el.cloneNode(true);
    ghost.classList.add('ld-ghost');
    ghost.dataset.mode = was ? 'night' : 'day';
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    el.before(ghost);
    flushSync(() => send({ type: 'mode', mode }));
    const o = el.getBoundingClientRect(), b = root.current.querySelector('.ld-stage:not(.ld-ghost) .ld-orb').getBoundingClientRect();
    const x = b.left + b.width / 2 - o.left, y = b.top + b.height / 2 - o.top;
    const r = Math.hypot(Math.max(x, o.width - x), Math.max(y, o.height - y));
    const a = el.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 1100, easing: 'cubic-bezier(.62, .02, .2, 1)' });
    a.onfinish = a.oncancel = () => ghost.remove();
  }, []);

  // Dragging a tab, by the visitor or by the tour: the tab follows the pointer, the others make room on their spring
  const tabEl = (id) => root.current.querySelector(`[data-tab="${id}"]`);
  const dragStart = useCallback((id) => {
    const el = tabEl(id);
    if (!el) return;
    const state = now.current.s, space = state.spaces[state.space];
    drag.current = { id, el, row: el.offsetHeight + 2, from: slotOf(space, id), n: space.order.length };
    el.dataset.drag = '';
  }, []);
  const dragMove = useCallback((dy) => {
    const d = drag.current;
    if (!d) return;
    const y = Math.max(-d.row * 0.4, Math.min((d.n - 0.6) * d.row, d.from * d.row + dy));
    d.el.style.setProperty('--y', `${y}px`);
    d.el.style.setProperty('--lean', `${Math.max(-2.4, Math.min(2.4, (y - (d.y ?? y)) * 0.35))}deg`);
    d.y = y;
    send({ type: 'move', id: d.id, to: Math.round(y / d.row) });
  }, []);
  const settleSoon = () => { clearTimeout(settle.current); settle.current = setTimeout(() => { if (!drag.current) send({ type: 'settle' }); }, 900); };
  const dragEnd = useCallback(() => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    delete d.el.dataset.drag;
    d.el.style.removeProperty('--y');
    d.el.style.removeProperty('--lean');
    settleSoon();
  }, []);

  // What the tour can do: the same changes as the controls, without ever taking the focus
  const act = useMemo(() => ({
    state: () => now.current.s,
    options: () => suggest(now.current.s),
    say: (cap) => send({ type: 'say', cap }),
    space: (i) => send({ type: 'space', i }),
    tab: (id) => send({ type: 'tab', id }),
    pick: (space, id) => send({ type: 'pick', space, id }),
    card: (on) => send({ type: 'panel', panel: on ? 'card' : null }),
    shield: (on) => send({ type: 'panel', panel: on ? 'shield' : null }),
    color: (color) => send({ type: 'look', look: { color } }),
    address: (text) => send({ type: 'type', text }),
    sleep: (on) => send({ type: 'sleep', on }),
    side: (side) => send({ type: 'side', side }),
    peek: (on) => send({ type: 'peek', on }),
    night: toggleNight,
    dragStart, dragMove, dragEnd,
  }), [toggleNight, dragStart, dragMove, dragEnd]);

  const play = useCallback((after) => {
    clearTimeout(quiet.current);
    setTour('on');
    loop.current?.start({ after, from: seen.current });
  }, []);

  // The visitor takes over. Once they have been still for QUIET ms the tour goes on from what they left: their space, colours,
  // tabs, side and theme, with the scene after the one they played. It waits while they are in the window with the keyboard,
  // and never comes back by itself once paused.
  const wake = useCallback(() => {
    clearTimeout(quiet.current);
    quiet.current = setTimeout(function again() {
      const f = root.current?.querySelector(':focus-visible');
      if (drag.current || (f && byKey.current)) { quiet.current = setTimeout(again, QUIET); return; }
      f?.blur();
      play(now.current.s.cap);
    }, QUIET);
  }, [play]);
  const take = useCallback((e) => {
    if (e?.target?.closest?.('[data-play]')) return;
    clearTimeout(quiet.current);
    if (now.current.tour === 'on') {
      loop.current?.stop();
      dragEnd();
      if (!e?.target?.closest?.('.ld-side')) send({ type: 'peek', on: false });
      if (now.current.s.typed !== null && !e?.target?.closest?.('.ld-address')) send({ type: 'type', text: null });
    }
    if (now.current.tour === 'paused') return;
    setTour('off');
    wake();
  }, [dragEnd, wake]);
  const onDown = (e) => { byKey.current = false; take(e); };
  // Where the pointer was last, in the preview's own pixels: the tour's cursor comes in from there
  const onMove = (e) => {
    const o = root.current.getBoundingClientRect(), k = o.width / root.current.offsetWidth || 1;
    seen.current = { x: (e.clientX - o.left) / k, y: (e.clientY - o.top) / k };
    if (!e.movementX && !e.movementY) return;
    if (tour === 'off') wake();
    if (tour === 'on' && e.target.closest('button, input, li')) loop.current?.hold(HOLD);
  };

  useEffect(() => {
    const r = document.documentElement;
    const read = () => setSiteNight(r.dataset.theme === 'night');
    read();
    // The page's own switch wins over the preview's
    const mo = new MutationObserver(() => { read(); send({ type: 'mode', mode: null, quiet: true }); });
    mo.observe(r, { attributes: true, attributeFilter: ['data-theme'] });
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const l = createLoop({ root: root.current, cursor: cursor.current, act, calm: () => q.matches });
    loop.current = l;
    const still = () => { now.current.calm = q.matches; delete cursor.current.dataset.on; };
    still();
    q.addEventListener('change', still);
    const io = new IntersectionObserver(([e]) => {
      l.see(e.isIntersecting);
      if (e.isIntersecting && now.current.tour === 'idle') { now.current.tour = 'on'; setTour('on'); l.start(); }
    }, { threshold: 0.3 });
    io.observe(win.current);
    document.addEventListener('visibilitychange', l.sync);
    return () => {
      mo.disconnect(); io.disconnect(); q.removeEventListener('change', still); document.removeEventListener('visibilitychange', l.sync);
      l.stop(); clearTimeout(quiet.current); clearTimeout(settle.current);
    };
  }, [act]);

  // The visitor's pointer on a tab: a mouse drags after a few pixels, a finger after a short press, so a swipe still scrolls
  const onTabDown = (e, id) => {
    if (e.button || e.target.closest('.ld-x')) return;
    const el = e.currentTarget, y0 = e.clientY, x0 = e.clientX, touch = e.pointerType === 'touch';
    let on = false, timer = 0;
    const k = () => root.current.getBoundingClientRect().width / root.current.offsetWidth || 1;
    const begin = () => { on = true; dragStart(id); };
    const block = (ev) => { if (on) ev.preventDefault(); };
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const far = Math.hypot(ev.clientX - x0, ev.clientY - y0);
      if (!on && touch && far > 8) return end();
      if (!on && !touch && far > 4) begin();
      if (on) { take(ev); dragMove((ev.clientY - y0) / k()); }
    };
    const end = () => {
      clearTimeout(timer);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      el.removeEventListener('touchmove', block);
      if (!on) return;
      dragEnd();
      // Letting go is not a click on the tab
      const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      el.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', swallow, true));
    };
    if (touch) timer = setTimeout(() => { begin(); dragMove(0); }, 240);
    el.addEventListener('touchmove', block, { passive: false });
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };

  const onTabKey = (e, id) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (e.key === 'Delete') { e.preventDefault(); send({ type: 'close', id }); return; }
    if (!step) return;
    e.preventDefault();
    const at = slotOf(sp, id);
    if (e.altKey) { send({ type: 'move', id, to: at + step }); settleSoon(); return; }
    tabEl(sp.order[at + step])?.querySelector('.ld-tab-go').focus();
  };

  const go = (o) => {
    if (!o) return;
    if (o.tab) send({ type: 'pick', space: o.space.id, id: o.tab.id });
    else send({ type: 'go', text: o.text });
    field.current?.blur();
  };
  const onFieldKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); go(options[s.active]); }
    else if (e.key === 'Escape') { e.stopPropagation(); send({ type: 'type', text: null }); field.current.blur(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length) send({ type: 'active', i: (s.active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length });
    }
  };
  const onKey = (e) => {
    if (e.target.tagName !== 'INPUT' || e.key === 'Tab') byKey.current = true;
    if (e.key === 'Tab' || e.key === 'Shift') return;
    take(e);
    if (e.key === 'Escape' && s.panel) { send({ type: 'panel', panel: null }); root.current.querySelector(`[data-ld="${s.panel === 'card' ? 'name' : 'shield'}"]`)?.focus(); }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); send({ type: 'side', side: s.side === 'compact' ? 'full' : 'compact' }); }
  };
  const mouse = (fn) => (e) => { if (e.pointerType === 'mouse') fn(e); };

  const asleep = sp.tabs.some((t) => t.asleep);
  const cap = captions[s.cap];
  // The few things the window itself has no control for
  const chips = [
    ['sleep', 'Let idle tabs sleep', I.zed, asleep, () => send({ type: 'sleep', on: !asleep })],
    ['compact', 'Compact mode', I.compact, s.side === 'compact', () => send({ type: 'side', side: s.side === 'compact' ? 'full' : 'compact' })],
    ['night', 'Night', night ? I.moon : I.sun, night, toggleNight],
  ];

  return (
    <section className="ld m-wrap" id="features" aria-labelledby="try-title">
      <div className="ld-head">
        <h2 className="m-title" id="try-title">Try it right here.</h2>
        <p className="m-lede">A space for each part of your day, in its own colour, by day and by night.</p>
      </div>

      <div className="ld-root" ref={root} data-tour={tour} onPointerDownCapture={onDown} onKeyDown={onKey} onPointerMove={mouse(onMove)}>
        <div className="ld-stage" ref={stage} data-mode={s.mode || undefined} style={{ '--ldc': sp.color, '--at': s.space }}>
          <div className="ld-land" aria-hidden="true">
            <span className="ld-stars" /><button type="button" className="ld-orb" data-ld="orb" tabIndex={-1} onClick={toggleNight} />
            <svg viewBox="0 0 2400 700" preserveAspectRatio="none"><path d="M0 330C260 250 420 190 700 236s430 150 760 76 520-160 940-52v440H0z" /></svg>
            <svg viewBox="0 0 2400 700" preserveAspectRatio="none"><path d="M0 420c340 40 520-120 860-112s460 164 800 128 480-150 740-104v368H0z" /></svg>
            <svg viewBox="0 0 2400 700" preserveAspectRatio="none"><path d="M0 520c220-60 480-96 760-40s520 90 860 12 560-60 780 8v200H0z" /></svg>
          </div>

          <div className="ld-win" ref={win} data-side={s.side} data-peek={s.peek || undefined} role="group" aria-label="Interactive preview of the Hune window">
            <div className="ld-top">
              <button type="button" className="ld-ib" data-ld="side" aria-label="Show icons only in the tab list" aria-pressed={s.side === 'icons'}
                onClick={() => send({ type: 'side', side: s.side === 'full' ? 'icons' : 'full' })}><Icon d={I.side} /></button>
              <button type="button" className="ld-ib ld-wide" aria-label="Reload the page" onClick={() => send({ type: 'reload' })}><Icon d={I.reload} className="ld-reload" key={s.hits} /></button>
              <div className="ld-address" data-open={editing || undefined}>
                <button type="button" className="ld-ib ld-shield" data-ld="shield" aria-label="Protection on this site" aria-expanded={s.panel === 'shield'}
                  onClick={() => send({ type: 'panel', panel: s.panel === 'shield' ? null : 'shield' })}><Icon d={I.shield} /></button>
                <input ref={field} data-ld="address" type="text" role="combobox" aria-label="Address bar" aria-expanded={editing} aria-controls="ld-options" aria-autocomplete="list"
                  aria-activedescendant={editing && options.length ? `ld-opt-${s.active}` : undefined} autoComplete="off" autoCapitalize="off" spellCheck="false" maxLength={60} placeholder="Search or type an address"
                  value={editing ? s.typed : cur?.url || ''} onFocus={() => send({ type: 'type', text: '' })} onChange={(e) => send({ type: 'type', text: e.target.value })}
                  onKeyDown={onFieldKey} onBlur={() => { if (now.current.s.typed !== null) send({ type: 'type', text: null }); }} />
                <ul className="ld-options" id="ld-options" role="listbox" aria-label="Suggestions" hidden={!editing || !options.length}>
                  {options.map((o, i) => (
                    <li key={o.tab ? o.tab.id : 'go'} id={`ld-opt-${i}`} data-opt={i} role="option" aria-selected={i === s.active} style={{ '--k': i, '--hue': o.tab?.hue }}
                      onPointerDown={(e) => { e.preventDefault(); go(o); }}>
                      {o.tab ? <i className="ld-fav" /> : <Icon d={I.arrow} />}
                      <b>{o.tab ? o.tab.title : o.text}</b>
                      {o.tab && <span style={{ '--c': o.space.color }}>{o.space.name}</span>}
                    </li>
                  ))}
                </ul>
              </div>
              <span className="ld-deco" aria-hidden="true">
                <Icon d={I.menu} /><Icon className="ld-wide" d="M6 12h12" /><Icon className="ld-wide" d="M6.5 6.5h11v11h-11z" /><Icon className="ld-wide" d={I.close} />
              </span>
            </div>

            <div className="ld-side" onPointerLeave={mouse(() => { if (s.peek && tour !== 'on') send({ type: 'peek', on: false }); })}>
              <button type="button" className="ld-new" disabled={sp.order.length >= MAX_TABS} aria-label="New tab" onClick={() => send({ type: 'new' })}><Icon d={I.plus} /><span>New tab</span></button>
              <div className="ld-lists">
                {s.spaces.map((space, i) => (
                  <ul key={space.id} className="ld-tabs" aria-label={`Tabs in ${space.name}`} inert={i !== s.space} style={{ '--p': i - s.space }}>
                    {space.tabs.map((t) => (
                      <li key={t.id} className="ld-tab" data-tab={t.id} data-cur={t.id === space.cur || undefined} data-asleep={t.asleep || undefined}
                        style={{ '--i': slotOf(space, t.id), '--hue': t.hue }} onPointerDown={(e) => onTabDown(e, t.id)}>
                        <button type="button" className="ld-tab-go" aria-current={t.id === space.cur || undefined} aria-label={t.asleep ? `${t.title}, asleep` : t.title}
                          title="Drag to move. With the keyboard: Alt and the arrows." onClick={() => send({ type: 'tab', id: t.id })} onKeyDown={(e) => onTabKey(e, t.id)}>
                          <i className="ld-fav" /><span>{t.title}</span>
                        </button>
                        <i className="ld-moon"><Icon d={I.moon} /></i>
                        <button type="button" className="ld-x" aria-label={`Close ${t.title}`} onClick={() => send({ type: 'close', id: t.id })}><Icon d={I.close} /></button>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
              <div className="ld-foot">
                <button type="button" className="ld-name" data-ld="name" aria-expanded={s.panel === 'card'} aria-label={`Edit the space ${sp.name}`}
                  onClick={() => send({ type: 'panel', panel: s.panel === 'card' ? null : 'card' })}>
                  <Icon d={SPACE_ICONS[sp.icon]} /><span key={sp.id}>{sp.name}</span>
                </button>
                <div className="ld-dots" role="group" aria-label="Spaces">
                  {s.spaces.map((space, i) => (
                    <button key={space.id} type="button" data-space={i} aria-label={space.name} aria-pressed={i === s.space} style={{ '--c': space.color }} onClick={() => send({ type: 'space', i })} />
                  ))}
                </div>
              </div>
            </div>

            <button type="button" className="ld-edge" data-ld="edge" tabIndex={-1} aria-hidden="true" onPointerEnter={mouse(() => { if (tour !== 'on') send({ type: 'peek', on: true }); })} onClick={() => send({ type: 'peek', on: true })} />

            <div className="ld-page" data-ld="page" onPointerDown={() => { if (s.peek) send({ type: 'peek', on: false }); if (s.panel) send({ type: 'panel', panel: null }); }}>
              <PageStack id={`${sp.id}-${sp.cur}-${s.hits}`} tab={cur} dir={s.dir} />
            </div>

            {s.panel === 'shield' && (
              <div className="ld-pop ld-guard" role="group" aria-label="Protection on this site">
                <p>{cur?.url.split('/')[0] || 'New tab'}</p>
                <svg viewBox="0 0 240 64" aria-hidden="true">
                  <path className="gust" pathLength="1" d="M8 48C54 8 92 14 124 34s64 18 108-8" />
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} r="3.2" style={{ '--k': i }} />)}
                </svg>
                <div className="ld-count" aria-label={`${cur?.blocked || 0} trackers blocked`}><Roll n={cur?.blocked || 0} /><span aria-hidden="true">{cur?.blocked === 1 ? 'tracker' : 'trackers'} blocked</span></div>
                <small>Strict protection, on by default</small>
              </div>
            )}

            {s.panel === 'card' && (
              <div className="ld-pop ld-card" role="group" aria-label="Edit space">
                <div className="ld-card-head"><i><Icon d={SPACE_ICONS[sp.icon]} /></i><b>Edit space</b></div>
                <input type="text" aria-label="Name of the space" maxLength={14} value={sp.name} onChange={(e) => send({ type: 'look', look: { name: e.target.value } })} />
                <p>Icon</p>
                <div className="ld-icons">
                  {Object.entries(SPACE_ICONS).map(([key, d]) => <button key={key} type="button" aria-label={key} aria-pressed={sp.icon === key} onClick={() => send({ type: 'look', look: { icon: key } })}><Icon d={d} /></button>)}
                </div>
                <p>Colour</p>
                <div className="ld-colors">
                  {COLORS.map(([key, c, label]) => <button key={key} type="button" data-color={c} aria-label={label} aria-pressed={sp.color === c} style={{ '--c': c }} onClick={() => send({ type: 'look', look: { color: c } })} />)}
                </div>
                <button type="button" className="ld-save" data-ld="save" onClick={() => { send({ type: 'panel', panel: null }); }}>Save</button>
              </div>
            )}
          </div>

          <div className="ld-dock">
            <div className="ld-cap" key={s.cap}><b>{cap.title}</b><p>{cap.text}</p></div>
            <div className="ld-chips" role="group" aria-label="Preview controls">
              {chips.map(([key, label, d, on, fn]) => (
                <button key={key} type="button" data-do={key} aria-pressed={on} aria-label={label} title={label} onClick={fn}><Icon d={d} /></button>
              ))}
                <button type="button" data-play aria-label={tour === 'on' ? 'Pause the tour' : 'Play the tour'} title={tour === 'on' ? 'Pause the tour' : 'Play the tour'}
                  onClick={() => { if (tour === 'on') { loop.current?.stop(); dragEnd(); clearTimeout(quiet.current); setTour('paused'); } else play(); }}>
                  <Icon d={tour === 'on' ? I.pause : I.play} />
                </button>
            </div>
          </div>
        </div>

        <div className="ld-cursor" ref={cursor} aria-hidden="true">
          <i /><svg viewBox="0 0 24 24"><path d="M5 3.2 19.2 11l-6.3 1.7-3.3 5.9z" /></svg>
        </div>
      </div>
      <p className="m-note ld-note">A preview drawn in this page, not the browser itself: sample sites, sample counts. In Hune, Firefox extensions run as they are, and mods are CSS files, for its interface or for any site.</p>
    </section>
  );
}
