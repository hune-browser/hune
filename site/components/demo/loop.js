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

  const scenes = [
    async () => {
      act.say('space');
      await wait(150);
      await click('[data-space="1"]', () => act.space(1));
      await wait(1700);
      await click('[data-space="2"]', () => act.space(2));
      await wait(1500);
    },
    async () => {
      await click('[data-ld="name"]', () => act.card(true));
      await wait(650);
      await click('[data-color="#D2697D"]', () => act.color('#D2697D'));
      await wait(620);
      await click('[data-color="#2F9A92"]', () => act.color('#2F9A92'));
      await wait(900);
      await click('[data-ld="save"]', () => act.card(false));
      await wait(700);
    },
    async () => {
      await click('[data-space="0"]', () => act.space(0));
      act.say('drag');
      await wait(900);
      const el = await move('[data-tab="trail"]', 0.45, 0.5);
      if (!el) return;
      await press(true);
      const k = root.getBoundingClientRect().width / root.offsetWidth || 1;
      const y0 = pos.y, x0 = pos.x, row = el.offsetHeight + 2;
      act.dragStart('trail');
      const follow = { stiff: 60, damp: 13, onMove: (p) => act.dragMove(p.y - y0, k) };
      await glide(() => ({ x: x0 + 8, y: y0 - row * 2.05 }), follow);
      await wait(220);
      await glide(() => ({ x: x0 + 3, y: y0 - row * 1.02 }), follow);
      await wait(120);
      act.dragEnd();
      await press(false);
      await wait(1000);
    },
    async () => {
      await click('[data-ld="address"]', () => act.address(''), 0.3);
      await wait(350);
      for (const s of ['t', 'ti', 'tid', 'tide']) { act.address(s); await wait(135); }
      await wait(750);
      await click('[data-opt="0"]', () => act.pick('personal', 'tides'), 0.3);
      await wait(1900);
    },
    async () => {
      await click('[data-tab="gazette"]', () => act.tab('gazette'), 0.4);
      await wait(700);
      await click('[data-ld="shield"]', () => act.shield(true));
      await wait(3000);
      await click('[data-ld="shield"]', () => act.shield(false));
      await wait(300);
    },
    async () => {
      await click('[data-do="sleep"]', () => act.sleep(true));
      await wait(2100);
      await click('[data-tab="trail"]', () => act.tab('trail'), 0.4);
      await wait(1900);
    },
    async () => {
      await click('[data-do="compact"]', () => act.compact(true));
      await wait(1300);
      await move('[data-ld="edge"]', 0.35, 0.45);
      act.peek(true);
      await wait(1500);
      await move('[data-ld="page"]', 0.62, 0.55);
      act.peek(false);
      await wait(700);
      await click('[data-do="compact"]', () => act.compact(false));
      await wait(700);
    },
    async () => {
      await click('[data-do="night"]', () => act.night());
      await wait(3000);
      await click('[data-do="night"]', () => act.night());
      await wait(1500);
      act.reset();
      await wait(1200);
    },
  ];

  const run = async () => {
    try {
      for (let i = 0; ; i = (i + 1) % scenes.length) await scenes[i]();
    } catch (e) {
      if (e !== STOP) throw e;
    }
  };

  return {
    start() {
      if (alive) return;
      alive = true;
      hold = 0;
      const o = root.getBoundingClientRect(), k = o.width / root.offsetWidth || 1;
      pos.x = o.width / k * 0.36; pos.y = o.height / k * 0.6; pos.vx = pos.vy = 0;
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
