// The blog's images, one function per image: each returns the HTML of one page (1200 x 675, or 1200 x 630 for the
// share cards), styled by kit.css. site/scripts/render-blog.mjs writes each to marketing/blog/<name>.html and renders it.
//
// Rules: one idea per image, a bold title, rounded cards, short lines. Every word on an image comes from the post it
// illustrates, from content/compare.js or from Hune's own interface strings (gecko/hune/chrome/pages): no invented
// numbers, dates or features. The browser mock-ups follow design/refonte/ (01-main-window, 02-first-launch); tab and
// folder names in them are examples, and page content is drawn as bars, never as text.
// Logos: Hune's from .da/ and gecko/hune/branding/; Arc's from site/public/brands/arc.svg (see THIRD-PARTY-NOTICES.md);
// the other browsers' from content/logos.js (simple-icons), as on /compare.

import { columns as cmpColumns, rows as cmpRows, CHECKED } from '../../content/compare.js';
import { logos } from '../../content/logos.js';

// Paths from site/marketing/blog/
const ASSET = {
  mark: '../../../.da/logo.svg',
  wordmark: '../../../gecko/hune/branding/wordmark-ink.svg',
  icon: '../../../gecko/hune/branding/icon.svg',
  arc: '../../public/brands/arc.svg',
  dune: '../../public/hero/day.webp',
};

const svg = (d, cls = 'ic', vb = '0 0 24 24') => `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${d}</svg>`;
const I = {
  sidebar: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M9 4.5v15"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  reload: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.5H15"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  lock: '<rect x="5.5" y="11" width="13" height="9" rx="2"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11"/>',
  star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
  more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  min: '<path d="M6 12h12"/>',
  max: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  layers: '<path d="M12 4l8 4.5-8 4.5-8-4.5z"/><path d="M4 13l8 4.5 8-4.5"/>',
  check: '<path d="M6 12.5l4 4 8-9"/>',
};
const tick = `<span class="tick">${svg(`<path d="M6 12.5l4 4 8-9"/>`, '')}</span>`;
const arrow = `<svg class="arrow" viewBox="0 0 44 22" aria-hidden="true"><path d="M2 11h38M31 3l9 8-9 8"/></svg>`;

const page = (body, { cls = 'fig', og = false } = {}) => `<!doctype html>
<html lang="en" data-theme="day"><head><meta charset="utf-8">
<link rel="stylesheet" href="kit.css">
</head><body>
<div class="page ${og ? 'og ' : ''}${cls}">${body}</div>
</body></html>`;

const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const title = (t, small = '') => `<h3 class="t">${t}${small ? `<small>${small}</small>` : ''}</h3>`;

// ---------- Hune's window, after design/refonte/01-main-window ----------

const fav = (tone) => `<i class="fav" style="background:var(--sp-${tone})"></i>`;
const row = (label, { tone = 'sand', sel = false, inside = false, mark = '', count = '' } = {}) =>
  `<div class="row${sel ? ' sel' : ''}${inside ? ' in' : ''}">${fav(tone)}<span>${label}</span>${count ? `<em class="count" style="font-style:normal">${count}</em>` : ''}${mark}</div>`;
const folder = (label, open, { count = '', mark = '' } = {}) =>
  `<div class="row">${svg(open ? I.down : I.right, 'chev')}<span>${label}</span>${count ? `<em class="count" style="font-style:normal">${count}</em>` : ''}${mark}</div>`;
const mk = (n) => `<span class="n mk">${n}</span>`;

// The tab list of one space: New tab, three Essentials, an open folder, a folded one, loose tabs, the space switcher.
const sidebar = ({ marks = {}, space = 'Work' } = {}) => `<div class="side" style="flex:1">
  <div class="row">${svg(I.plus, 'chev')}<span>New tab</span></div>
  <div class="ess" style="position:relative"><i style="background:var(--sp-rose);color:var(--sp-rose-ink)"></i><i style="background:var(--sp-sage);color:var(--sp-sage-ink)"></i><i style="background:var(--sp-sand);color:var(--sp-sand-ink)"></i>${marks.ess ? mk(marks.ess) : ''}</div>
  ${folder('Project', true, { mark: marks.folder ? mk(marks.folder) : '' })}
  ${row('Roadmap', { tone: 'sage', inside: true })}
  ${row('Team notes', { tone: 'rose', inside: true })}
  ${folder('Reading', false, { count: '4', mark: marks.folded ? mk(marks.folded) : '' })}
  ${row('Design review', { tone: 'dusk', sel: true })}
  ${row('Docs', { tone: 'sand' })}
  <div class="sw" style="position:relative">${svg(I.layers, 'chev')}<span>${space}</span><span class="dots"><i class="on" style="background:var(--sp-dusk-ink)"></i><i style="background:var(--sp-sage-ink)"></i><i style="background:var(--sp-rose-ink)"></i></span>${marks.space ? mk(marks.space) : ''}</div>
</div>`;

const topbar = ({ marks = {}, url = '<b>example.org</b>/notes' } = {}) => `<div class="bar">
  <span style="position:relative;display:flex">${svg(I.sidebar)}${marks.toggle ? `<span class="n mk" style="right:auto;left:calc(100% + 6px)">${marks.toggle}</span>` : ''}</span>
  ${svg(I.back)}${svg(I.reload)}
  <div class="addr" style="min-width:0">${svg(I.lock)}<span>${url}</span><span style="flex:1"></span>${svg(I.star)}</div>
  ${svg(I.more)}${svg(I.min)}${svg(I.max)}${svg(I.close)}
</div>`;

const pageContent = `<div class="lines"><i class="h"></i><i style="width:92%"></i><i style="width:86%"></i><div class="img"></div><i style="width:94%"></i><i style="width:80%"></i><i style="width:88%"></i><i style="width:60%"></i></div>`;

const windowMock = ({ u = 1.6, compact = false, marks = {}, style = '' } = {}) =>
  `<div class="win${compact ? ' compact' : ''}" style="--u:${u}px;${style}">${topbar({ marks })}${compact ? '<div></div>' : sidebar({ marks })}<div class="pagecard">${pageContent}</div></div>`;

// ---------- Covers: no text, one object, calm ----------

const COVERS = {
  // Arc's mark, a gust of wind, Hune's app icon.
  'arc-is-closing-cover': () => page(`
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:40px">
      <div style="width:250px;height:250px;border-radius:58px;background:var(--page);display:grid;place-items:center;box-shadow:0 0 0 2.5px var(--border),0 30px 60px -36px rgba(43,33,24,.45)">
        <img src="${ASSET.arc}" alt="" style="width:172px;height:auto">
      </div>
      <svg viewBox="0 0 240 120" style="width:240px;height:120px;overflow:visible" aria-hidden="true">
        <path d="M8 74 C 52 30, 92 104, 138 62 S 196 34, 226 54" fill="none" stroke="var(--muted)" stroke-width="7" stroke-linecap="round"/>
        <path d="M206 34 L228 55 L200 66" fill="none" stroke="var(--muted)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M30 98 C 70 76, 104 110, 150 92" fill="none" stroke="var(--border)" stroke-width="6" stroke-linecap="round"/>
      </svg>
      <img src="${ASSET.icon}" alt="" style="width:250px;height:250px;display:block;filter:drop-shadow(0 30px 30px rgba(43,33,24,.22))">
    </div>`, { cls: '' }),

  // Hune's app icon under a night sky.
  'hune-v1-cover': () => page(`
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,#05050A 0%,#0D0C17 55%,#1A1624 100%)"></div>
    <div style="position:absolute;left:50%;top:50%;width:520px;height:520px;translate:-50% -50%;border-radius:50%;background:radial-gradient(closest-side,rgba(169,155,230,.22),rgba(169,155,230,0))"></div>
    <svg viewBox="0 0 1200 675" style="position:absolute;inset:0" aria-hidden="true">
      <g fill="#F3EADF" opacity=".55"><circle cx="160" cy="120" r="2"/><circle cx="310" cy="70" r="1.5"/><circle cx="470" cy="150" r="1.6"/><circle cx="780" cy="90" r="1.8"/><circle cx="930" cy="170" r="1.4"/><circle cx="1060" cy="80" r="2"/><circle cx="1110" cy="240" r="1.5"/><circle cx="90" cy="300" r="1.4"/><circle cx="240" cy="420" r="1.2"/><circle cx="1000" cy="460" r="1.3"/></g>
      <path d="M0 600 C 240 540, 420 610, 640 570 S 1000 520, 1200 560 V 675 H 0 Z" fill="#1C1822"/>
      <path d="M0 640 C 300 600, 560 660, 820 625 S 1100 600, 1200 615 V 675 H 0 Z" fill="#120F16"/>
    </svg>
    <img src="${ASSET.icon}" alt="" style="position:absolute;left:50%;top:46%;translate:-50% -50%;width:270px;height:270px;filter:drop-shadow(0 0 1.5px rgba(243,234,223,.35)) drop-shadow(0 34px 50px rgba(0,0,0,.6))">`, { cls: '' }),
};

// ---------- Share cards (1200 x 630) ----------

const og = (tag, t, object, { night = false } = {}) => page(`
  <div style="position:absolute;inset:0;${night ? 'background:linear-gradient(180deg,#05050A,#1A1624)' : ''}"></div>
  <div style="position:absolute;left:72px;top:64px;bottom:64px;width:600px;display:flex;flex-direction:column;justify-content:space-between">
    <img src="${night ? '../../../gecko/hune/branding/wordmark-sand.svg' : ASSET.wordmark}" alt="Hune" style="height:52px;width:auto;align-self:flex-start">
    <div>
      <p class="mono" style="margin:0 0 20px;font-size:22px;letter-spacing:.08em;text-transform:uppercase;color:${night ? '#B3A69A' : 'var(--muted)'}">${tag}</p>
      <p style="margin:0;font-weight:600;font-size:64px;line-height:1.04;letter-spacing:-.035em;color:${night ? '#F3EADF' : 'var(--text)'};text-wrap:balance">${t}</p>
    </div>
  </div>
  <div style="position:absolute;right:72px;top:0;bottom:0;display:flex;align-items:center">${object}</div>`, { cls: '', og: true });

const OG = {
  'arc-is-closing-og': () => og('Blog · Switching', 'Arc is closing. Where to go next.', `
    <div style="display:flex;flex-direction:column;align-items:center;gap:26px">
      <div style="width:180px;height:180px;border-radius:42px;background:var(--page);display:grid;place-items:center;box-shadow:0 0 0 2.5px var(--border)"><img src="${ASSET.arc}" alt="" style="width:124px;height:auto"></div>
      <svg viewBox="0 0 24 60" style="width:24px;height:60px" aria-hidden="true"><path d="M12 4v48M4 44l8 10 8-10" fill="none" stroke="var(--muted)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <img src="${ASSET.icon}" alt="" style="width:180px;height:180px">
    </div>`),
  'hune-v1-og': () => og('Blog · Announcement', 'Hune v1.', `<img src="${ASSET.icon}" alt="" style="width:300px;height:300px;filter:drop-shadow(0 0 1.5px rgba(243,234,223,.35))">`, { night: true }),
};

// ---------- Figures: Arc is closing ----------

const FIGS = {
  // Source: arc.net, "A farewell to Arc", read 2026-12-09 (as in content/blog.js).
  'arc-is-closing-timeline': () => {
    const items = [
      ['22 October 2026', 'New Arc accounts can no longer be created.', 'The latest Arc adds an export of all your data.'],
      ['23 November 2026', 'Arc Search on iOS and Android:', 'AI features off, no more sign-in or tab sync.'],
      ['22 December 2026', 'Arc stops working on macOS and Windows.', 'Accounts are deactivated; their personal data is deleted within 30 days.'],
    ];
    const col = ([d, a, b], i) => `<div style="display:flex;flex-direction:column;gap:22px;min-width:0">
      <div style="display:flex;align-items:center;gap:16px"><span class="dot" style="width:26px;height:26px;background:${i === 2 ? 'var(--dusk)' : 'var(--text)'};box-shadow:0 0 0 8px var(--bg)"></span><span class="mono" style="font-size:24px;font-weight:500;color:${i === 2 ? 'var(--dusk)' : 'var(--text)'}">${d}</span></div>
      <div class="card ${i === 2 ? 'rose' : ''}" style="flex:1;gap:12px"><p class="h" style="font-size:28px">${a}</p><p class="p">${b}</p></div></div>`;
    return page(`${title('Arc’s last three months')}
      <div style="position:relative;flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:28px;min-height:0">
        <div style="position:absolute;left:13px;right:0;top:13px;height:3px;background:var(--border);border-radius:2px"></div>
        ${items.map(col).join('')}
      </div>
      <p class="src">Source: arc.net, read 9 December 2026</p>`);
  },

  'arc-is-closing-checklist': () => {
    const q = [
      ['Engine', 'Chromium or Gecko, and whose extensions?'],
      ['Privacy', 'What is blocked before you touch a setting?'],
      ['Tab model', 'Down the side, along the top, in folders?'],
      ['Spaces', 'Their own cookies and sign-ins, or only tabs?'],
      ['Import', 'What comes over from Arc, and what does not?'],
      ['Price', 'If it is free, who pays for it?'],
      ['Who runs it', 'Is the code open? What if it stops?'],
    ];
    const item = ([h, p], i) => `<div style="display:flex;gap:20px;align-items:center;border-top:2.5px solid var(--border);min-height:0">
      <span class="n">${i + 1}</span><div style="min-width:0"><p class="h">${h}</p><p class="p" style="margin-top:4px">${p}</p></div></div>`;
    return page(`${title('Seven questions for your next browser')}
      <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(4,1fr);grid-auto-flow:column;column-gap:56px;min-height:0">
        ${q.map(item).join('')}
        <div style="border-top:2.5px solid var(--border);display:flex;align-items:center"><p class="p" style="font-size:26px;color:var(--muted)">Ask them of every browser, Hune included.</p></div>
      </div>`);
  },

  // Rows and levels read from content/compare.js, nothing retyped.
  'arc-is-closing-compare': () => {
    const ids = ['hune', 'arc', 'zen', 'firefox', 'chrome'];
    const labels = [
      ['Vertical tabs', 'Vertical tabs'],
      ['Spaces', 'Spaces'],
      ['Tab folders or groups', 'Folders or groups'],
      ['Tracker and ad blocking by default', 'Blocks trackers by default'],
      ['No telemetry by default', 'No telemetry by default'],
      ['Open source and licence', 'Open source'],
    ];
    const cols = ids.map((id) => [cmpColumns.findIndex((c) => c.id === id), cmpColumns.find((c) => c.id === id)]);
    const grid = 'display:grid;grid-template-columns:380px repeat(5,1fr);align-items:center';
    const head = `<div style="${grid};height:78px">
      <span></span>${cols.map(([, c]) => `<div style="display:flex;flex-direction:column;align-items:center;gap:6px"><span style="font-weight:600;font-size:28px;letter-spacing:-.02em">${c.name}</span><span class="mono" style="font-size:19px;color:var(--muted)">${c.engine}</span></div>`).join('')}</div>`;
    const body = labels.map(([key, label]) => {
      const r = cmpRows.find((x) => x.label === key);
      return `<div style="${grid};flex:1;border-top:2.5px solid var(--border)"><span style="font-weight:600;font-size:26px;line-height:1.15">${label}</span>${cols.map(([i]) => `<span style="display:grid;place-items:center"><i class="dot" data-level="${r.cells[i][0]}"></i></span>`).join('')}</div>`;
    }).join('');
    const legend = [['yes', 'Yes'], ['part', 'Partly'], ['no', 'No'], ['unclear', 'Not stated']]
      .map(([l, t]) => `<span style="display:flex;align-items:center;gap:10px"><i class="dot" data-level="${l}" style="width:22px;height:22px"></i>${t}</span>`).join('');
    return page(`${title('Leaving Arc: five browsers side by side')}
      <div style="position:relative;flex:1;display:flex;flex-direction:column;min-height:0">
        <div style="position:absolute;top:0;bottom:0;left:calc(380px + (100% - 380px) / 5 * 0);width:calc((100% - 380px) / 5);background:var(--tint-sand);border-radius:var(--r-tile)"></div>
        <div style="position:relative;display:flex;flex-direction:column;flex:1">${head}${body}</div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px">
        <div style="display:flex;gap:22px;font-size:22px;font-weight:500;color:var(--text-2)">${legend}</div>
        <span class="mono" style="font-size:18px;color:var(--muted)">From hunebrowser.app/compare, checked ${longDate(CHECKED)}</span></div>`);
  },

  // Arc's names on arc.net; Hune's from content/features.js. Matched by hand: v1 does not read Arc's layout.
  'arc-is-closing-spaces': () => {
    const map = [
      ['Spaces', 'Spaces', 'Each with its colour', 4],
      ['Favorites', 'Essentials', 'Shared by every space', 1],
      ['Pinned tabs', 'A folder at the top', 'Named as you like', 2],
      ['Folders', 'Folders', 'Asleep when folded', 3],
    ];
    const line = ([a, b, c, n]) => `<div style="display:grid;grid-template-columns:40px 190px 1fr;gap:18px;align-items:center;border-top:2.5px solid var(--border);flex:1">
      <span class="n" style="width:40px;height:40px;font-size:20px">${n}</span>
      <span style="font-size:24px;font-weight:500;color:var(--muted)">${a}</span>
      <div><p class="h" style="font-size:28px">${b}</p><p class="p" style="font-size:23px;margin-top:2px">${c}</p></div></div>`;
    return page(`${title('Arc’s pieces, rebuilt in Hune', 'Matched by hand: v1 does not read Arc’s layout')}
      <div style="flex:1;display:grid;grid-template-columns:430px 1fr;gap:56px;min-height:0">
        <div style="background:var(--frame);border-radius:22px;box-shadow:0 0 0 2.5px var(--border);display:flex;--u:1.28px;overflow:hidden">${sidebar({ marks: { ess: 1, folder: 2, folded: 3, space: 4 } })}</div>
        <div style="display:flex;flex-direction:column;min-height:0">
          <div style="display:grid;grid-template-columns:40px 190px 1fr;gap:18px;padding-bottom:12px"><span></span><span class="k">In Arc</span><span class="k">In Hune</span></div>
          ${[map[1], map[2], map[3], map[0]].map(line).join('')}
        </div>
      </div>`);
  },

  'arc-is-closing-steps': () => {
    const steps = [
      ['Export from Arc', 'While it still opens. Keep the files backed up.'],
      ['Install Hune', 'The welcome tour finds your other browsers.'],
      ['Passwords last', 'A CSV file holds them in clear text. Import, then delete it.'],
      ['Rebuild your spaces', 'One Hune space per Arc space.'],
      ['Keep the export', 'Until you stop reaching for something.'],
    ];
    const card = ([h, p], i) => `<div class="card${i === 0 ? ' rose' : ''}" style="gap:14px;padding:24px 22px">
      <span class="n${i === 0 ? ' dusk' : ''}">${i + 1}</span><p class="h" style="font-size:28px">${h}</p><p class="p" style="font-size:23px">${p}</p></div>`;
    return page(`${title('Moving before 22 December', 'Step 1 first: Arc’s export works only while Arc does')}
      <div style="flex:1;display:grid;grid-template-columns:repeat(5,1fr);gap:16px;min-height:0">${steps.map(card).join('')}</div>`);
  },

  // ---------- Figures: Hune v1 ----------

  'hune-v1-window': () => {
    const notes = [
      ['Essentials', 'The sites you always need, in every space'],
      ['Folders', 'Named by you, asleep when folded'],
      ['Spaces', 'Each with its own colour'],
      ['Ctrl+B', 'Hides the tab list'],
    ];
    return page(`${title('Tabs down the side, in folders and spaces')}
      <div style="flex:1;display:grid;grid-template-columns:720px 1fr;gap:40px;min-height:0">
        ${windowMock({ u: 1.08, marks: { ess: 1, folder: 2, space: 3, toggle: 4 }, style: 'height:100%' })}
        <div class="notes">${notes.map(([h, p], i) => `<div class="note"><span class="n">${i + 1}</span><div><p class="h">${h}</p><p class="p">${p}</p></div></div>`).join('')}</div>
      </div>`);
  },

  'hune-v1-compact': () => page(`${title('Compact mode is one shortcut away')}
    <div style="flex:1;display:grid;grid-template-columns:1fr auto 1fr;gap:28px;align-items:center;min-height:0">
      <div style="display:flex;flex-direction:column;gap:18px;height:100%">
        <span class="k">Tab list shown</span>
        ${windowMock({ u: 0.82, style: 'flex:1' })}
      </div>
      <div style="display:flex;flex-direction:column;align-items:center;gap:14px;padding-top:40px">
        <span style="display:flex;gap:8px"><span class="kbd">Ctrl</span><span class="kbd">B</span></span>${arrow}
      </div>
      <div style="display:flex;flex-direction:column;gap:18px;height:100%">
        <span class="k">The page takes the whole window</span>
        ${windowMock({ u: 0.82, compact: true, style: 'flex:1' })}
      </div>
    </div>
    <p class="p" style="margin-top:22px;font-size:24px;color:var(--muted)">Move the pointer to the edge and the list slides back over the page.</p>`),

  // design/refonte/02-first-launch step 3, with Hune's English strings (gecko/hune/chrome/pages/import.js and the
  // welcome page). No counts: the real step shows what it finds on your PC.
  'hune-v1-import': () => {
    const small = (d, px, color = 'var(--text)', sw = 2) => svg(d, '').replace('<svg class=""', `<svg style="width:${px}px;height:${px}px;fill:none;stroke:${color};stroke-width:${sw};stroke-linecap:round;stroke-linejoin:round"`);
    const steps = ['Theme', 'Language', 'Import', 'Search', 'Ads', 'Spaces'];
    const step = (s, i) => `<div style="display:flex;align-items:center;gap:12px;height:34px;padding:0 10px;border-radius:10px;font-size:17px;${i === 2 ? 'background:var(--page);' : ''}${i > 2 ? 'color:var(--text-2);' : ''}">${i < 2 ? `<span class="tick" style="width:22px;height:22px">${small(I.check, 13, 'var(--bg)', 3.4)}</span>` : `<span style="display:grid;place-items:center;width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 1.5px ${i === 2 ? 'var(--text)' : 'var(--muted)'};font:500 12px/1 var(--font-mono)">${i + 1}</span>`}${s}</div>`;
    const browsers = [['zen', 'Zen'], ['chrome', 'Chrome'], ['brave', 'Brave'], ['firefox', 'Firefox']];
    const tile = ([id, name], i) => `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border-radius:16px;background:var(--page);box-shadow:inset 0 0 0 ${i === 0 ? '2.5px var(--text)' : '1.5px var(--border)'};height:86px">
      <svg viewBox="0 0 24 24" style="width:26px;height:26px;fill:var(--text)" aria-hidden="true"><path d="${logos[id]}"/></svg>
      <span style="font-size:17px;font-weight:500">${name}</span><span style="font-size:13px;color:var(--muted)">Main profile</span></div>`;
    const box = (on) => `<span style="width:20px;height:20px;border-radius:6px;flex:none;display:grid;place-items:center;${on ? 'background:var(--text)' : 'box-shadow:inset 0 0 0 1.5px var(--muted)'}">${on ? small(I.check, 14, 'var(--bg)', 3.4) : ''}</span>`;
    const kinds = [['Bookmarks', true], ['History', true, 'Last 90 days'], ['Cookies, to stay signed in', true], ['Open tabs', true], ['Passwords', false, '', 'From a CSV file exported from the browser, asked only if ticked']];
    const kind = ([t, on, sel, d], i) => `<div style="display:flex;align-items:center;gap:14px;padding:0 16px;height:${d ? 50 : 38}px;${i ? 'border-top:1.5px solid var(--border);' : ''}">${box(on)}<span style="flex:1;display:flex;flex-direction:column;gap:3px"><span style="font-size:16px">${t}</span>${d ? `<span style="font-size:12.5px;color:var(--muted)">${d}</span>` : ''}</span>${sel ? `<span style="display:flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 14px;border-radius:9px;background:var(--surface);font-size:14px">${sel}${small(I.down, 16)}</span>` : ''}</div>`;
    return page(`<div style="position:absolute;inset:0;padding:44px 64px 44px;display:flex;flex-direction:column">${title('The welcome tour finds your other browsers')}
      <div style="flex:1;display:grid;grid-template-columns:330px 1fr;border-radius:22px;overflow:hidden;box-shadow:0 0 0 2.5px var(--border);min-height:0;background:var(--page)">
        <div style="position:relative;background:url(${ASSET.dune}) 62% 100% / cover">
          <img src="${ASSET.wordmark}" alt="Hune" style="position:absolute;left:24px;top:22px;height:34px">
          <div style="position:absolute;left:18px;right:18px;bottom:18px;padding:8px;border-radius:16px;background:rgba(255,250,243,.62);backdrop-filter:blur(10px);display:flex;flex-direction:column;gap:2px">${steps.map(step).join('')}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;padding:18px 32px 16px;min-height:0">
          <div style="display:flex;align-items:baseline;justify-content:space-between"><p style="margin:0;font-weight:500;font-size:30px;letter-spacing:-.02em;line-height:1">Bring your things</p><span class="mono" style="font-size:13px;color:var(--text-2)">3 / 6</span></div>
          <p style="margin:0;font-size:14.5px;line-height:1.35;color:var(--text-2)">Hune reads your data on this computer and writes it into Hune. Nothing leaves your device.</p>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:4px">${browsers.map(tile).join('')}</div>
          <div style="border-radius:16px;box-shadow:inset 0 0 0 1.5px var(--border)">${kinds.map(kind).join('')}</div>
          <div style="margin-top:auto;display:flex;align-items:center;gap:20px;font-size:15px"><span>${small(I.back, 16).replace('<svg style="', '<svg style="vertical-align:-3px;margin-right:6px;')}Back</span><span style="flex:1"></span><span>Skip</span><span style="padding:12px 22px;border-radius:12px;background:var(--accent);color:var(--on-accent);font-weight:500">Import and continue</span></div>
        </div>
      </div></div>`, { cls: '' });
  },

  // From the post's table (content/blog.js) and content/compare.js.
  'hune-v1-private': () => {
    const cards = [
      ['sage', 'Trackers', 'Blocked', 'Strict tracking protection, from the first launch'],
      ['sage', 'Ads', 'uBlock Origin', 'Offered in the welcome tour, ticked by default'],
      ['sage', 'Usage data', 'None sent', 'Telemetry is off'],
      ['sand', 'Account', 'None', 'No account to create, no sync service'],
      ['sand', 'DRM', 'Off', 'Until you turn it on'],
      ['sand', 'Connections', 'All listed', 'Each one Hune makes on its own, and how to turn it off'],
    ];
    return page(`${title('Private before you change a setting')}
      <div style="flex:1;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:20px;min-height:0">
        ${cards.map(([tone, k, h, p]) => `<div class="card ${tone}" style="gap:10px"><span class="k" style="color:var(--tint-${tone}-ink)">${k}</span><p class="h" style="font-size:32px">${h}</p><p class="p" style="margin-top:auto;font-size:23px">${p}</p></div>`).join('')}
      </div>`);
  },

  // gecko/docs/releases.md, "Hune's own updater".
  'hune-v1-release': () => {
    const steps = [
      ['Fetch', '<span class="mono" style="font-size:18px;letter-spacing:-.02em">hune-release.json</span>', 'At launch, without cookies'],
      ['Signature', 'Ed25519', 'Checked with the key built into Hune'],
      ['Download', 'Size and SHA-256', 'Must match the list, or the file is deleted'],
      ['Restart', 'Update ready', 'Installed when you restart Hune'],
    ];
    const card = ([k, h, p], i) => `<div class="card${i === 1 ? ' sand' : ''}" style="gap:12px;padding:24px 24px"><span class="n">${i + 1}</span><span class="k">${k}</span><p class="h" style="font-size:29px">${h}</p><p class="p" style="font-size:23px">${p}</p></div>`;
    return page(`${title('How Hune checks an update')}
      <div style="flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;min-height:0">${steps.map(card).join('')}</div>
      <div class="card ghost" style="margin-top:20px;flex-direction:row;align-items:center;gap:16px;padding:18px 26px">${tick}<p class="p" style="font-size:24px">A failed check stops the update. A failed install puts the old version back.</p></div>`);
  },
};

// The images each post uses, in the order they appear (content/blog.js names them by these ids).
export const images = { ...COVERS, ...FIGS };
export const shareCards = OG;
