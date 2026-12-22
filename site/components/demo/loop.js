import { COLORS } from '../../content/demo';

// The tour that plays while nobody touches the preview: a cursor on a spring, and a script of small async steps.
// Everything runs on one requestAnimationFrame, which stops when the preview is off screen or in a hidden tab, and waits a
// moment when a mouse moves over a control. With reduced motion (calm) the same scenes play without the cursor or its travel:
// each change happens in place. stop() rejects the step in progress, so a visitor's click takes over in the same frame.
const STOP = Symbol('stop');

export function createLoop({ root, cursor, act, calm }) {
  let raf = 0, last = 0, tasks = [], alive = false, visible = false, hold = 0;
  let marked = null;
  const pos = { x: 0, y: 0, vx: 0, vy: 0 };

  const paint = () => { cursor.style.transform = `translate3d(${pos.x.toFixed(2)}px, ${pos.y.toFixed(2)}px, 0)`; };

  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (now < hold) return;
    if (!calm()) cursor.dataset.on = '';
    tasks = tasks.filter((t) => !t.step(dt) || (t.resolve(), false));
  };
  const sync = () => {
    const go = alive && visible && !document.hidden;
    if (go && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const task = (step) => new Promise((resolve, reject) => {
    if (!alive) reject(STOP);
    else tasks.push({ step, resolve, reject });
  });

  const wait = (ms) => { let left = ms / 1000; return task((dt) => (left -= dt) <= 0); };

  // Where an element is, in the preview's own pixels (the entrance scales it)
  const at = (el, fx = 0.5, fy = 0.5) => {
    const r = el.getBoundingClientRect(), o = root.getBoundingClientRect(), k = o.width / root.offsetWidth || 1;
    return { x: (r.left - o.left + r.width * fx) / k, y: (r.top - o.top + r.height * fy) / k };
  };
  const mark = (el) => {
    if (marked) delete marked.dataset.h;
    marked = el || null;
    if (marked) marked.dataset.h = '';
  };

  // To a point that may itself be moving. A sideways push at the start bends the way there, as a wrist does.
  const glide = (goal, { stiff = 78, damp = 15.5, onMove } = {}) => {
    if (calm()) { Object.assign(pos, goal(), { vx: 0, vy: 0 }); onMove?.(pos); return wait(450); }
    const g0 = goal();
    const dx = g0.x - pos.x, dy = g0.y - pos.y;
    pos.vx += -dy * 1.1; pos.vy += dx * 1.1;
    let time = 0;
    return task((dt) => {
      const g = goal();
      time += dt;
      for (let i = 0; i < 4; i++) {
        const h = dt / 4;
        pos.vx += ((g.x - pos.x) * stiff - pos.vx * damp) * h; pos.vy += ((g.y - pos.y) * stiff - pos.vy * damp) * h;
        pos.x += pos.vx * h; pos.y += pos.vy * h;
      }
      paint();
      onMove?.(pos);
      return time > 2.5 || (Math.hypot(g.x - pos.x, g.y - pos.y) < 1.2 && Math.hypot(pos.vx, pos.vy) < 26);
    });
  };

  const find = (sel) => root.querySelector(sel);
  const move = async (sel, fx, fy) => {
    const el = find(sel);
    if (!el) return null;
    mark(null);
    await glide(() => at(el, fx, fy));
    mark(el);
    return el;
  };
  const press = async (down) => { if (down) cursor.dataset.down = ''; else delete cursor.dataset.down; await wait(down ? 110 : 60); };
  // Moves to a control, presses it, and does what the control does
  const click = async (sel, fn, fx, fy) => {
    if (!await move(sel, fx, fy)) return;
    await wait(90);
    await press(true);
    fn();
    await press(false);
  };

  // Every scene reads the state it finds and works from there: the visitor's space, colours, tabs, side and theme stay as
  // they left them. A scene that has nothing to work with is skipped.
  const now = () => act.state();
  const space = () => now().spaces[now().space];

  // Closes what is open, so the next scene has the window to itself
  const tidy = async () => {
    if (now().panel === 'card') await click('[data-ld="save"]', () => act.card(false));
    if (now().panel === 'shield') await click('[data-ld="shield"]', () => act.shield(false));
  };
  // Brings the tab list within reach: from the edge in compact mode, opened again from icons only
  const reach = async () => {
    if (now().side === 'icons') { await click('[data-ld="side"]', () => act.side('full')); await wait(700); }
    if (now().side === 'compact' && !now().peek) { await move('[data-ld="edge"]', 0.35, 0.45); act.peek(true); await wait(750); }
  };
  const leave = async () => {
    if (now().side !== 'compact' || !now().peek) return;
    await move('[data-ld="page"]', 0.62, 0.55);
    act.peek(false);
    await wait(600);
  };

  const scenes = {
    space: async () => {
      act.say('space');
      await reach();
      for (const pause of [1700, 1500]) {
        const to = (now().space + 1) % now().spaces.length;
        await click(`[data-space="${to}"]`, () => act.space(to));
        await wait(pause);
      }
    },
    colour: async () => {
      await reach();
      const used = now().spaces.map((s) => s.color);
      const free = COLORS.map(([, c]) => c).filter((c) => !used.includes(c));
      const at0 = COLORS.findIndex(([, c]) => c === space().color);
      const [a, b] = [free[at0 % free.length], free[(at0 + 3) % free.length]];
      await click('[data-ld="name"]', () => act.card(true));
      await wait(650);
      await click(`[data-color="${a}"]`, () => act.color(a));
      await wait(620);
      await click(`[data-color="${b}"]`, () => act.color(b));
      await wait(900);
      await tidy();
      await wait(700);
    },
    drag: async () => {
      const { order } = space();
      if (order.length < 2) return;
      await reach();
      act.say('drag');
      const id = order[order.length - 1], end = order.length > 2 ? 1 : 0;
      const el = await move(`[data-tab="${id}"]`, 0.45, 0.5);
      if (!el) return;
      await press(true);
      const k = root.getBoundingClientRect().width / root.offsetWidth || 1;
      const y0 = pos.y, x0 = pos.x, row = el.offsetHeight + 2, up = order.length - 1;
      act.dragStart(id);
      const follow = { stiff: 60, damp: 13, onMove: (p) => act.dragMove(p.y - y0, k) };
      await glide(() => ({ x: x0 + 8, y: y0 - row * (up + 0.05) }), follow);
      await wait(220);
      if (end) await glide(() => ({ x: x0 + 3, y: y0 - row * (up - 0.98) }), follow);
      await wait(120);
      act.dragEnd();
      await press(false);
      await wait(1000);
    },
    // Finds the open page with the most trackers stopped, which the next scene then shows
    address: async () => {
      const open = now().spaces.flatMap((s) => s.tabs.map((t) => ({ s, t }))).filter(({ s, t }) => !['new', 'go'].includes(t.page) && !(s === space() && t.id === s.cur));
      const goal = open.sort((a, b) => b.t.blocked - a.t.blocked)[0];
      if (!goal) return;
      const word = goal.t.title.toLowerCase().replace(/^the /, '').slice(0, 4);
      await click('[data-ld="address"]', () => act.address(''), 0.3);
      await wait(350);
      for (let i = 1; i <= word.length; i++) { act.address(word.slice(0, i)); await wait(135); }
      await wait(750);
      const at = act.options().findIndex((o) => o.tab?.id === goal.t.id);
      if (at < 0) { act.address(null); return; }
      await click(`[data-opt="${at}"]`, () => act.pick(goal.s.id, goal.t.id), 0.3);
      await wait(1700);
    },
    shield: async () => {
      const tab = space().tabs.find((t) => t.id === space().cur);
      if (!tab?.blocked) return;
      await click('[data-ld="shield"]', () => act.shield(true));
      await wait(3000);
      await tidy();
      await wait(300);
    },
    // Nobody touches anything: the idle tabs fall asleep, then a click wakes one
    sleep: async () => {
      const idle = space().order.filter((id) => id !== space().cur);
      if (!idle.length) return;
      await reach();
      await move('[data-ld="page"]', 0.4, 0.62);
      act.sleep(true);
      await wait(2300);
      const id = idle[idle.length >> 1];
      await click(`[data-tab="${id}"]`, () => act.tab(id), 0.4);
      await wait(1900);
      await leave();
    },
    compact: async () => {
      const side = now().side;
      if (side !== 'compact') { act.side('compact'); await wait(1300); } else act.say('compact');
      await reach();
      await wait(900);
      await leave();
      if (side !== 'compact') { act.side(side); await wait(800); }
    },
    night: async () => {
      await click('[data-ld="orb"]', () => act.night(), 0.45, 0.2);
      await wait(3000);
      await click('[data-ld="orb"]', () => act.night(), 0.45, 0.2);
      await wait(1500);
    },
  };
  const names = Object.keys(scenes);
  let next = 0;

  const run = async () => {
    try {
      await tidy();
      for (;; next = (next + 1) % names.length) { await scenes[names[next]](); await wait(150); }
    } catch (e) {
      if (e !== STOP) throw e;
    }
  };

  return {
    // `after`: the scene the visitor has just played by hand; the tour goes on with the one that follows. `from`: where the
    // cursor comes in, the place their pointer was last seen.
    start({ after, from } = {}) {
      if (alive) return;
      if (names.includes(after)) next = (names.indexOf(after) + 1) % names.length;
      alive = true;
      hold = 0;
      const o = root.getBoundingClientRect(), k = o.width / root.offsetWidth || 1;
      pos.x = from?.x ?? o.width / k * 0.36; pos.y = from?.y ?? o.height / k * 0.6; pos.vx = pos.vy = 0;
      paint();
      sync();
      run();
    },
    stop() {
      if (!alive) return;
      alive = false;
      const left = tasks;
      tasks = [];
      left.forEach((t) => t.reject(STOP));
      mark(null);
      delete cursor.dataset.on;
      delete cursor.dataset.down;
      sync();
    },
    // A mouse moving over a control: the tour waits a moment, so the control does not slip away from under the pointer
    hold(ms) {
      hold = performance.now() + ms;
      delete cursor.dataset.on;
    },
    see(v) { visible = v; sync(); },
    sync,
  };
}
