// The blog's drawings, as SVG, in the page's colours (day and night).
//   headerSvg(motif, tag)    a post's header (1200 x 630): on its card, at the top of the post, and rendered to the
//                            share card PNG (day colours) by scripts/render-blog.mjs. Tag top left, wordmark top right.
//   figureSvg(name, tag)     a section figure (1200 x 500), label top left. Real data where there is some.
//
// One system for all of them: the same faint 100 px grid, one object per drawing built from tiles (radius 40, 4 px
// ink outline, filled with the page colour), 4 px lines, rows as 14 px pills at 15 % ink, a single orange (night:
// violet) accent, labels in JetBrains Mono, figures in Red Hat Display. No interface mock-ups, no sticker outlines.
// Arc's logo comes from Arc's own file (public/brands/arc.svg, see THIRD-PARTY-NOTICES.md): its coloured shapes only,
// without the white outline of the file.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { columns } from '../content/compare.js';

const PALETTES = {
  page: {
    paper: 'var(--b-paper)', ink: 'var(--text)', muted: 'var(--muted)', accent: 'var(--dusk)', tile: 'var(--bg)',
    sans: 'var(--font-sans)', mono: 'var(--font-mono)',
  },
  day: {
    paper: '#F7EFE3', ink: '#2B2118', muted: '#7A6A58', accent: '#E0763A', tile: '#FBF6EE',
    sans: "'Red Hat Display', sans-serif", mono: "'JetBrains Mono', monospace",
  },
};

// Arc's mark: the six coloured shapes of its file, cropped to them (the file's white outline and black base left out)
const arcFile = readFileSync(path.join(process.cwd(), 'public/brands/arc.svg'), 'utf8');
const arcShapes = [...arcFile.matchAll(/<path d="[mM]\d[^"]*"[^>]*fill="#[0-9a-f]{6}"[^>]*>(?:<\/path>)?/g)].map((m) => m[0]).join('');
const arc = (cx, cy, w) => {
  const h = Math.round((w * 61) / 71);
  return `<svg x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" viewBox="6 5 71 61">${arcShapes}</svg>`;
};

// Hune's two strokes (the paths of components/Logo.js, repeated so this module stays plain JS for the render script)
const HUNE_RIGHT = 'M361.882 0.192827L373.169 3.3673C376.179 4.17065 377.967 7.26171 377.164 10.2714L344.194 133.794C344.194 133.794 324.955 205.871 403.071 230.147C406.046 231.072 407.888 234.164 407.085 237.174L406 242.184C405.197 245.193 402.059 246.951 399.009 246.321C330.018 232.06 283.945 301.471 277 322.184C276.01 325.137 272.906 326.867 269.897 326.064L261.918 323.329C258.908 322.525 257.132 319.439 257.793 316.395C267.934 269.703 252.116 210.733 202.133 193.729C199.421 192.806 197.68 190.133 198.043 187.369C198.107 186.882 198.187 186.395 198.187 185.903L198.187 182.155C198.187 181.664 198.236 181.168 198.425 180.715C199.499 178.139 202.409 176.706 205.203 177.338C303.418 199.54 331.233 95.8437 355 4.18372C355.782 1.16838 358.872 -0.610515 361.882 0.192827Z';
const HUNE_LEFT = 'M44.3606 371.591L34.1041 367.6C31.0944 366.797 29.3058 363.706 30.1092 360.696L63.0797 237.174C63.0797 237.174 82.3186 165.096 4.20219 140.82C1.22748 139.896 -0.614711 136.803 0.188631 133.794L1.5 128.684C2.30335 125.674 5.44035 123.917 8.49303 124.537C77.8726 138.633 119.821 63.6219 126.912 42.0787C127.886 39.1198 130.99 37.3804 134 38.1837L147.052 41.2811C150.062 42.0845 151.84 45.1686 151.177 48.2123C140.912 95.3261 155.253 159.837 205.146 177.219C207.852 178.161 209.593 180.834 209.23 183.598C209.166 184.085 209.086 184.573 209.086 185.064L209.086 188.813C209.086 189.304 209.037 189.8 208.848 190.253C207.774 192.828 204.864 194.261 202.07 193.63C103.855 171.428 75.0091 275.94 51.2422 367.6C50.4604 370.616 47.3703 372.395 44.3606 371.591Z';
const hune = (c, cx, cy, w) => {
  const h = Math.round((w * 372) / 408);
  return `<svg x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" viewBox="0 0 408 372" style="fill:${c.ink}"><path d="${HUNE_RIGHT}"/><path d="${HUNE_LEFT}"/></svg>`;
};

// The parts every drawing is built from
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tile = (c, x, y, w, h, fill = c.tile, stroke = c.ink) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="40" style="fill:${fill};stroke:${stroke}" stroke-width="4"/>`;
// Arc's colours need a light ground: the tiles that hold its mark keep the day colours at night too, like paper
const PAPER = { tile: '#FBF6EE', ink: '#2B2118' };
const pill = (c, x, y, w, hot = false) => `<rect x="${x}" y="${y - 7}" width="${w}" height="14" rx="7" style="fill:${hot ? c.accent : c.ink}" opacity="${hot ? 1 : 0.15}"/>`;
const tick = (c, cx, cy, hot = false) => `<circle cx="${cx}" cy="${cy}" r="15" style="fill:${hot ? c.accent : c.ink}"/><path d="M${cx - 6.5} ${cy + 0.5} L${cx - 1.5} ${cy + 5.5} L${cx + 7} ${cy - 5}" fill="none" style="stroke:${c.tile}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const open = (c, cx, cy, hot = false) => `<circle cx="${cx}" cy="${cy}" r="13" fill="none" style="stroke:${hot ? c.accent : c.ink}" stroke-width="4" stroke-dasharray="5 6" opacity="${hot ? 1 : 0.5}"/>`;
const text = (c, x, y, t, { size = 30, anchor = 'middle', color = c.muted, font = c.mono, weight = 500, spacing = 3 } = {}) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" style="font-family:${font};fill:${color}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}">${esc(String(t))}</text>`;

// The browsers on the compare page, by engine (content/compare.js)
const byEngine = (e) => columns.filter((col) => col.engine === e);
export const engineCounts = () => ({ chromium: byEngine('Chromium').length, gecko: byEngine('Gecko').length });

const HEADERS = {
  // Arc: a calendar page for the day Arc stops, Arc's mark on it
  calendar: (c) => `
<path d="M520 126 V164 M680 126 V164" style="stroke:${c.ink}" stroke-width="12" stroke-linecap="round"/>
${tile(c, 410, 150, 380, 410, PAPER.tile)}
<path d="M410 190 a40 40 0 0 1 40 -40 H750 a40 40 0 0 1 40 40 V250 H410 Z" style="fill:${PAPER.ink}"/>
${text(c, 600, 211, '22 DEC 2026', { size: 32, color: PAPER.tile, spacing: 4 })}
${arc(600, 400, 230)}`,
  // The benchmark post: a stopwatch, the first stretch of its dial marked
  stopwatch: (c) => {
    const cx = 600; const cy = 382; const r = 172;
    const at = (deg, rr) => [cx + rr * Math.sin((deg * Math.PI) / 180), cy - rr * Math.cos((deg * Math.PI) / 180)];
    const [ex, ey] = at(118, r - 34);
    const [hx, hy] = at(118, r - 52);
    const ticks = Array.from({ length: 12 }, (_, i) => { const [x1, y1] = at(i * 30, r - 18); const [x2, y2] = at(i * 30, r - (i % 3 ? 30 : 40)); return `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`; }).join(' ');
    return `<rect x="566" y="140" width="68" height="30" rx="10" style="fill:${c.ink}"/><rect x="590" y="168" width="20" height="46" rx="4" style="fill:${c.ink}"/>
<path d="M${at(42, r + 2)[0]} ${at(42, r + 2)[1]} l20 -20" style="stroke:${c.ink}" stroke-width="16" stroke-linecap="round"/>
<circle cx="${cx}" cy="${cy}" r="${r}" style="fill:${c.tile};stroke:${c.ink}" stroke-width="4"/>
<path d="${ticks}" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round" opacity=".3"/>
<path d="M${cx} ${cy - (r - 34)} A${r - 34} ${r - 34} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" style="stroke:${c.accent}" stroke-width="14" stroke-linecap="round"/>
<path d="M${cx} ${cy} L${hx.toFixed(1)} ${hy.toFixed(1)}" style="stroke:${c.ink}" stroke-width="8" stroke-linecap="round"/>
<circle cx="${cx}" cy="${cy}" r="14" style="fill:${c.ink}"/>`;
  },
};

const FIGURES = {
  // Tabs down the side: a tall tile, its tabs listed down one edge
  sidebar: (c) => `${tile(c, 450, 110, 300, 330)}
<path d="M530 150 V400" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round" opacity=".15"/>
${[0, 1, 2, 3, 4].map((i) => { const y = 170 + i * 52; const hot = i === 1; return `<circle cx="496" cy="${y}" r="9" style="fill:${hot ? c.accent : c.ink}" opacity="${hot ? 1 : 0.35}"/>${pill(c, 556, y, [140, 110, 160, 90, 130][i], hot)}`; }).join('')}`,
  // Seven questions: seven ticks; the fifth, import, marked
  checklist: (c) => `${tile(c, 370, 100, 460, 350)}
${[0, 1, 2, 3, 4, 5, 6].map((i) => { const y = 148 + i * 42; const hot = i === 4; return `${tick(c, 426, y, hot)}${pill(c, 462, y, [250, 190, 290, 210, 320, 170, 240][i], hot)}`; }).join('')}`,
  // By engine: two tiles, the count, one dot per browser, Hune's marked
  engines: (c) => [['CHROMIUM', byEngine('Chromium'), 255], ['GECKO', byEngine('Gecko'), 655]].map(([name, list, x]) => `${tile(c, x, 110, 290, 330)}
${text(c, x + 145, 270, list.length, { size: 150, color: c.ink, font: c.sans, spacing: -4 })}
${text(c, x + 145, 326, name)}
${list.map((col, i) => `<circle cx="${x + 145 - ((list.length - 1) * 38) / 2 + i * 38}" cy="386" r="12" style="fill:${col.us ? c.accent : c.ink}" opacity="${col.us ? 1 : 0.85}"/>`).join('')}`).join(''),
  // Fits, not yet: five and five; the first reason it does not fit yet (no Mac) marked
  fit: (c) => [['FITS', 255, tick], ['NOT YET', 655, open]].map(([name, x, mark], k) => `${tile(c, x, 100, 290, 350)}
${text(c, x + 40, 158, name, { anchor: 'start', size: 26 })}
${[0, 1, 2, 3, 4].map((i) => { const y = 214 + i * 50; const hot = k === 1 && i === 0; return `${mark(c, x + 56, y, hot)}${pill(c, x + 92, y, [150, 120, 160, 100, 140][(i + k) % 5], hot)}`; }).join('')}`).join(''),
  // From Arc to Hune: two tiles, one arrow
  move: (c) => `${tile(c, 270, 130, 260, 260, PAPER.tile)}${arc(400, 260, 170)}
<path d="M580 260 H648" style="stroke:${c.accent}" stroke-width="8" stroke-linecap="round"/><path d="M626 236 L652 260 L626 284" fill="none" style="stroke:${c.accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
${tile(c, 670, 130, 260, 260)}${hune(c, 800, 260, 150)}`,
};

export const MOTIF_NAMES = Object.keys(HEADERS);
export const FIGURE_NAMES = Object.keys(FIGURES);

const grid = (c, h) => {
  const v = Array.from({ length: 11 }, (_, i) => `M${(i + 1) * 100} 0V${h}`);
  const hz = Array.from({ length: Math.floor((h - 1) / 100) }, (_, i) => `M0 ${(i + 1) * 100}H1200`);
  return `<path d="${[...v, ...hz].join('')}" fill="none" style="stroke:${c.ink}" stroke-width="1" opacity=".06" vector-effect="non-scaling-stroke"/>`;
};

const frame = (c, h, inner, withGrid = true) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${h}" width="1200" height="${h}" aria-hidden="true" focusable="false">
${withGrid ? `<rect width="1200" height="${h}" style="fill:${c.paper}"/>
${grid(c, h)}` : ''}
${inner}
</svg>`;

const pick = (palette) => {
  const c = PALETTES[palette];
  if (!c) throw new Error(`blogArt: unknown palette ${palette}`);
  return c;
};

// withGrid false: the page draws the grid behind it (the featured card, whose drawing does not fill its column)
export function headerSvg(motif, tag, palette = 'page', withGrid = true) {
  const c = pick(palette);
  if (!HEADERS[motif]) throw new Error(`blogArt: unknown motif ${motif}`);
  return frame(c, 630, `${text(c, 64, 90, tag.toUpperCase(), { anchor: 'start' })}
${text(c, 1136, 94, 'Hune', { anchor: 'end', size: 42, color: c.ink, font: c.sans, spacing: -1 })}
${HEADERS[motif](c)}`, withGrid);
}

export function figureSvg(name, tag, palette = 'page') {
  const c = pick(palette);
  if (!FIGURES[name]) throw new Error(`blogArt: unknown figure ${name}`);
  return frame(c, 500, `${text(c, 64, 84, tag.toUpperCase(), { anchor: 'start' })}
${FIGURES[name](c)}`);
}
