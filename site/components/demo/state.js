import { spaces } from '../../content/demo';

export const MAX_TABS = 7;

const seed = () => spaces.map((s) => ({ ...s, tabs: s.tabs.map((t) => ({ ...t })), order: s.tabs.map((t) => t.id) }));

// `tabs` keeps the order of the DOM and `order` the order on screen: a tab that moves only gets a new index, so its spring
// is never cut by a move in the DOM. settle brings the DOM back in line once nothing moves, for the keyboard and screen readers.
export const initial = () => ({
  space: 0, spaces: seed(), dir: null, hits: 0, serial: 0,
  side: 'full', peek: false, panel: null, typed: null, active: 0, mode: null, cap: 'space',
});

const edit = (s, i, patch) => s.spaces.map((sp, j) => (j === i ? { ...sp, ...(typeof patch === 'function' ? patch(sp) : patch) } : sp));
export const slotOf = (sp, id) => sp.order.indexOf(id);

function open(s, i, id) {
  const sp = s.spaces[i];
  const dir = i !== s.space ? (i > s.space ? 'right' : 'left') : slotOf(sp, id) >= slotOf(sp, sp.cur) ? 'down' : 'up';
  return {
    ...s, space: i, dir, panel: s.panel === 'shield' ? null : s.panel, typed: null,
    spaces: edit(s, i, { cur: id, tabs: sp.tabs.map((t) => (t.id === id ? { ...t, asleep: false } : t)) }),
  };
}

export function reduce(s, a) {
  const sp = s.spaces[s.space];
  switch (a.type) {
    case 'say': return { ...s, cap: a.cap };
    case 'space':
      if (a.i === s.space) return { ...s, cap: 'space' };
      return { ...open(s, a.i, s.spaces[a.i].cur), cap: 'space', panel: null };
    case 'tab': return { ...open(s, s.space, a.id), cap: sp.tabs.find((t) => t.id === a.id)?.asleep ? 'sleep' : s.cap };
    case 'pick': return { ...open(s, s.spaces.findIndex((x) => x.id === a.space), a.id), cap: 'address' };
    case 'move': {
      const from = slotOf(sp, a.id), to = Math.max(0, Math.min(sp.order.length - 1, a.to));
      if (from === to) return s;
      const order = sp.order.filter((x) => x !== a.id);
      order.splice(to, 0, a.id);
      return { ...s, cap: 'drag', spaces: edit(s, s.space, { order }) };
    }
    case 'settle': return { ...s, spaces: s.spaces.map((x) => ({ ...x, tabs: x.order.map((id) => x.tabs.find((t) => t.id === id)) })) };
    case 'new': case 'go': {
      const id = `t${s.serial + 1}`;
      const tab = a.type === 'new'
        ? { id, title: 'New tab', url: '', page: 'new', hue: '#9A8A78', blocked: 0 }
        : { id: sp.cur || id, title: a.text, url: a.text, page: 'go', hue: sp.color, blocked: 0 };
      const next = { ...s, serial: s.serial + 1, hits: s.hits + 1, dir: 'down', typed: null, panel: null };
      if (a.type === 'go' && sp.cur) return { ...next, spaces: edit(s, s.space, { tabs: sp.tabs.map((t) => (t.id === sp.cur ? tab : t)) }) };
      if (sp.order.length >= MAX_TABS) return s;
      return { ...next, spaces: edit(s, s.space, { tabs: [...sp.tabs, tab], order: [...sp.order, id], cur: id }) };
    }
    case 'close': {
      const at = slotOf(sp, a.id);
      const order = sp.order.filter((x) => x !== a.id);
      const cur = sp.cur === a.id ? order[Math.min(at, order.length - 1)] ?? null : sp.cur;
      return {
        ...s, dir: 'up', panel: null,
        spaces: edit(s, s.space, { order, cur, tabs: sp.tabs.filter((t) => t.id !== a.id).map((t) => (t.id === cur ? { ...t, asleep: false } : t)) }),
      };
    }
    case 'sleep': return { ...s, cap: 'sleep', panel: null, spaces: edit(s, s.space, { tabs: sp.tabs.map((t) => ({ ...t, asleep: a.on && t.id !== sp.cur })) }) };
    case 'look': return { ...s, cap: 'colour', spaces: edit(s, s.space, a.look) };
    case 'panel': return { ...s, panel: a.panel, typed: null, cap: a.panel === 'card' ? 'colour' : a.panel === 'shield' ? 'shield' : s.cap };
    case 'side': return { ...s, side: a.side, peek: false, panel: null, cap: 'compact' };
    case 'peek': return { ...s, peek: a.on };
    case 'type': return { ...s, typed: a.text, active: 0, panel: null, cap: a.text === null ? s.cap : 'address' };
    case 'active': return { ...s, active: a.i };
    case 'reload': return { ...s, hits: s.hits + 1, dir: 'down' };
    case 'mode': return { ...s, mode: a.mode, cap: a.quiet ? s.cap : 'night' };
    case 'reset': return { ...initial(), dir: s.space ? 'left' : 'up', hits: s.hits, serial: s.serial, mode: s.mode };
    default: return s;
  }
}

// What the address bar lists: open tabs whose name or address has the text, then the text itself as a page to open
export function suggest(s) {
  const q = (s.typed || '').trim().toLowerCase();
  const found = s.spaces.flatMap((sp) => sp.order.map((id) => ({ space: sp, tab: sp.tabs.find((t) => t.id === id) })))
    .filter(({ tab }) => tab && tab.page !== 'new' && (!q || `${tab.title} ${tab.url}`.toLowerCase().includes(q)))
    .slice(0, q ? 3 : 4);
  return q ? [...found, { text: s.typed.trim() }] : found;
}
