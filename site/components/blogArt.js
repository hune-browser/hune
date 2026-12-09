// The blog's drawings, as SVG. One simple object per drawing on a faint grid, in the page's colours (day and night).
//   headerSvg(motif, tag)    a post's header (1200 x 630): on its card, at the top of the post, and rendered to the
//                            share card PNG (day colours) by scripts/render-blog.mjs. Tag top left, wordmark top right.
//   figureSvg(name, tag)     a section figure (1200 x 500), label top left. Real data where there is some.
// No interface mock-ups. Arc's logo is Arc's own file (public/brands/arc.svg, see THIRD-PARTY-NOTICES.md), not redrawn.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { columns } from '../content/compare.js';

const PALETTES = {
  page: {
    paper: 'var(--b-paper)', ink: 'var(--text)', muted: 'var(--muted)', accent: 'var(--dusk)', sand: 'var(--tint-sand)', on: 'var(--bg)',
    sans: 'var(--font-sans)', mono: 'var(--font-mono)',
  },
  day: {
    paper: '#F7EFE3', ink: '#2B2118', muted: '#7A6A58', accent: '#E0763A', sand: '#F6E3C8', on: '#FBF6EE',
    sans: "'Red Hat Display', sans-serif", mono: "'JetBrains Mono', monospace",
  },
};

// Arc's logo: the inner markup of its 82 x 68 file, placed with a nested <svg>
const arcInner = readFileSync(path.join(process.cwd(), 'public/brands/arc.svg'), 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const arcLogo = (x, y, w) => `<svg x="${x}" y="${y}" width="${w}" height="${Math.round((w * 68) / 82)}" viewBox="0 0 82 68">${arcInner}</svg>`;

// Hune's two strokes (the paths of components/Logo.js, repeated so this module stays plain JS for the render script)
const HUNE_RIGHT = 'M361.882 0.192827L373.169 3.3673C376.179 4.17065 377.967 7.26171 377.164 10.2714L344.194 133.794C344.194 133.794 324.955 205.871 403.071 230.147C406.046 231.072 407.888 234.164 407.085 237.174L406 242.184C405.197 245.193 402.059 246.951 399.009 246.321C330.018 232.06 283.945 301.471 277 322.184C276.01 325.137 272.906 326.867 269.897 326.064L261.918 323.329C258.908 322.525 257.132 319.439 257.793 316.395C267.934 269.703 252.116 210.733 202.133 193.729C199.421 192.806 197.68 190.133 198.043 187.369C198.107 186.882 198.187 186.395 198.187 185.903L198.187 182.155C198.187 181.664 198.236 181.168 198.425 180.715C199.499 178.139 202.409 176.706 205.203 177.338C303.418 199.54 331.233 95.8437 355 4.18372C355.782 1.16838 358.872 -0.610515 361.882 0.192827Z';
const HUNE_LEFT = 'M44.3606 371.591L34.1041 367.6C31.0944 366.797 29.3058 363.706 30.1092 360.696L63.0797 237.174C63.0797 237.174 82.3186 165.096 4.20219 140.82C1.22748 139.896 -0.614711 136.803 0.188631 133.794L1.5 128.684C2.30335 125.674 5.44035 123.917 8.49303 124.537C77.8726 138.633 119.821 63.6219 126.912 42.0787C127.886 39.1198 130.99 37.3804 134 38.1837L147.052 41.2811C150.062 42.0845 151.84 45.1686 151.177 48.2123C140.912 95.3261 155.253 159.837 205.146 177.219C207.852 178.161 209.593 180.834 209.23 183.598C209.166 184.085 209.086 184.573 209.086 185.064L209.086 188.813C209.086 189.304 209.037 189.8 208.848 190.253C207.774 192.828 204.864 194.261 202.07 193.63C103.855 171.428 75.0091 275.94 51.2422 367.6C50.4604 370.616 47.3703 372.395 44.3606 371.591Z';
const huneLogo = (c, x, y, w) => `<svg x="${x}" y="${y}" width="${w}" height="${Math.round((w * 372) / 408)}" viewBox="0 0 408 372" style="fill:${c.ink}"><path d="${HUNE_RIGHT}"/><path d="${HUNE_LEFT}"/></svg>`;

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tick = (cx, cy, r, color) => `<path d="M${cx - r * 0.45} ${cy + r * 0.02} L${cx - r * 0.1} ${cy + r * 0.36} L${cx + r * 0.48} ${cy - r * 0.34}" fill="none" style="stroke:${color}" stroke-width="${Math.max(3, r * 0.22)}" stroke-linecap="round" stroke-linejoin="round"/>`;
const label = (c, x, y, t, size = 30, anchor = 'start', color = c.muted) => `<text x="${x}" y="${y}" text-anchor="${anchor}" style="font-family:${c.mono};fill:${color}" font-size="${size}" font-weight="500" letter-spacing="3">${esc(t)}</text>`;
const bar = (c, x, y, w, h, color, opacity) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" style="fill:${color}" opacity="${opacity}"/>`;
const arrow = (c, d, head) => `<path d="${d}" fill="none" style="stroke:${c.accent}" stroke-width="7" stroke-linecap="round"/><path d="${head}" fill="none" style="stroke:${c.accent}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;

// The browsers on the compare page, by engine (content/compare.js)
const byEngine = (e) => columns.filter((col) => col.engine === e);
export const engineCounts = () => ({ chromium: byEngine('Chromium').length, gecko: byEngine('Gecko').length });
const dots = (c, cx, y, list) => list.map((col, i) => `<circle cx="${cx - ((list.length - 1) * 46) / 2 + i * 46}" cy="${y}" r="16" style="fill:${col.us ? c.accent : c.ink}"/>`).join('');

const HEADERS = {
  // Arc: Arc's logo under the arc of a sun that sets on the day Arc stops
  sunset: (c) => `
<path d="M300 440 A300 300 0 0 1 900 440" fill="none" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 16" opacity=".5"/>
<circle cx="300" cy="440" r="9" style="fill:${c.ink}"/>
<path d="M830 440 A70 70 0 0 1 970 440 Z" style="fill:${c.accent}"/>
<path d="M120 440 H1080" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round"/>
<path d="M848 472 H952 M872 498 H928 M890 524 H910" style="stroke:${c.accent}" stroke-width="7" stroke-linecap="round" opacity=".7"/>
${arcLogo(468, 196, 264)}
${label(c, 900, 590, '22 DEC 2026', 30, 'middle', c.ink)}`,
  // Hune v1: the top of the mast (the hune), a flag in the wind, over a dune
  mast: (c) => `
<path d="M0 548 C260 528 420 466 600 472 C790 478 930 538 1200 526 V630 H0 Z" style="fill:${c.sand}"/>
<path d="M0 548 C260 528 420 466 600 472 C790 478 930 538 1200 526" fill="none" style="stroke:${c.ink}" stroke-width="3" opacity=".35"/>
<path d="M600 472 V150" style="stroke:${c.ink}" stroke-width="10" stroke-linecap="round"/>
<path d="M546 236 H654 L640 262 H560 Z" style="fill:${c.ink}"/>
<path d="M606 150 C664 146 716 162 770 184 C716 206 664 218 606 216 Z" style="fill:${c.accent}"/>
<path d="M240 214 C330 196 410 206 500 188 M300 270 C376 256 432 264 516 250" fill="none" style="stroke:${c.ink}" stroke-width="3" stroke-linecap="round" opacity=".35"/>`,
};

const FIGURES = {
  // Tabs down the side: a list of tabs along one edge
  sidebar: (c) => `<path d="M400 110 V420" style="stroke:${c.ink}" stroke-width="6" stroke-linecap="round"/>` +
    [220, 170, 250, 140, 200].map((w, i) => {
      const y = 135 + i * 62; const hot = i === 1;
      return `<circle cx="452" cy="${y}" r="12" style="fill:${hot ? c.accent : c.ink}"/>${bar(c, 484, y - 14, w, 28, hot ? c.accent : c.ink, hot ? 0.9 : 0.18)}`;
    }).join(''),
  // Seven questions: seven ticked lines, the fifth (import, the hard part when leaving Arc) marked
  checklist: (c) => [260, 200, 300, 220, 340, 180, 260].map((w, i) => {
    const y = 126 + i * 46; const hot = i === 4;
    return `<circle cx="440" cy="${y}" r="16" style="fill:${hot ? c.accent : c.ink}"/>${tick(440, y, 16, c.on)}${bar(c, 476, y - 6, w, 12, hot ? c.accent : c.ink, hot ? 0.75 : 0.2)}`;
  }).join(''),
  // The browsers on the compare page, by engine; Hune's dot marked
  engines: (c) => {
    const ch = byEngine('Chromium'); const ge = byEngine('Gecko');
    const big = (x, n) => `<text x="${x}" y="272" text-anchor="middle" style="font-family:${c.sans};fill:${c.ink}" font-size="132" font-weight="500" letter-spacing="-4">${n}</text>`;
    return `<path d="M600 140 V430" style="stroke:${c.ink}" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round" opacity=".4"/>
${big(330, ch.length)}${label(c, 330, 330, 'CHROMIUM', 30, 'middle')}${dots(c, 330, 400, ch)}
${big(870, ge.length)}${label(c, 870, 330, 'GECKO', 30, 'middle')}${dots(c, 870, 400, ge)}`;
  },
  // A good fit, not yet a fit: five and five
  fit: (c) => [0, 1, 2, 3, 4].map((i) => {
    const y = 140 + i * 62;
    return `<circle cx="380" cy="${y}" r="20" style="fill:${c.ink}"/>${tick(380, y, 20, c.on)}${bar(c, 420, y - 6, [150, 120, 90, 170, 130][i], 12, c.ink, 0.2)}
<circle cx="740" cy="${y}" r="19" fill="none" style="stroke:${i === 0 ? c.accent : c.ink}" stroke-width="4" stroke-dasharray="6 7" opacity="${i === 0 ? 1 : 0.6}"/>${bar(c, 780, y - 6, [110, 160, 130, 100, 150][i], 12, i === 0 ? c.accent : c.ink, i === 0 ? 0.7 : 0.15)}`;
  }).join(''),
  // From Arc to Hune: the two marks and a gust between them
  move: (c) => `${arcLogo(268, 158, 220)}
${arrow(c, 'M520 270 C580 220 640 300 700 250 C720 234 738 232 756 238', 'M740 220 L762 240 L738 258')}
${huneLogo(c, 800, 160, 190)}`,
  // Private by default: a padlock
  padlock: (c) => `
<path d="M520 240 V190 a80 80 0 0 1 160 0 V240" fill="none" style="stroke:${c.ink}" stroke-width="22" stroke-linecap="round"/>
<rect x="470" y="230" width="260" height="190" rx="30" style="fill:${c.ink}"/>
<circle cx="600" cy="306" r="22" style="fill:${c.accent}"/><rect x="590" y="318" width="20" height="52" rx="8" style="fill:${c.accent}"/>`,
  // Switching: from one box to the other, on the same computer
  transfer: (c) => `
<rect x="250" y="160" width="250" height="200" rx="26" fill="none" style="stroke:${c.ink}" stroke-width="4" stroke-dasharray="10 10" opacity=".5"/>
${[150, 120, 170].map((w, i) => bar(c, 290, 206 + i * 42, w, 14, c.ink, 0.18)).join('')}
${arrow(c, 'M520 260 C570 220 620 300 676 258', 'M662 236 L682 256 L658 274')}
<rect x="700" y="160" width="250" height="200" rx="26" style="fill:${c.sand};stroke:${c.ink}" stroke-width="4"/>
${[150, 120, 170].map((w, i) => bar(c, 740, 206 + i * 42, w, 14, c.ink, 0.75)).join('')}`,
  // Signed releases: a manifest with a seal
  seal: (c) => `
<rect x="440" y="100" width="290" height="330" rx="22" style="fill:${c.paper};stroke:${c.ink}" stroke-width="4"/>
${[200, 160, 210, 140, 120].map((w, i) => bar(c, 480, 150 + i * 44, w, 12, c.ink, 0.2)).join('')}
<circle cx="716" cy="396" r="64" style="fill:${c.accent}"/>${tick(716, 396, 64, c.on)}`,
  // What comes next: a rising line over the steps still empty
  roadmap: (c) => [0, 1, 2, 3].map((i) => {
    const h = 90 + i * 50; const x = 280 + i * 170;
    return i === 0
      ? `<rect x="${x}" y="${430 - h}" width="130" height="${h}" rx="18" style="fill:${c.ink}"/>`
      : `<rect x="${x}" y="${430 - h}" width="130" height="${h}" rx="18" fill="none" style="stroke:${c.ink}" stroke-width="4" stroke-dasharray="10 10" opacity=".45"/>`;
  }).join('') + `<path d="M345 300 C480 290 560 230 690 200 C800 174 880 140 965 110" fill="none" style="stroke:${c.accent}" stroke-width="7" stroke-linecap="round"/><circle cx="345" cy="300" r="14" style="fill:${c.accent}"/>`,
};

export const MOTIF_NAMES = Object.keys(HEADERS);
export const FIGURE_NAMES = Object.keys(FIGURES);

const grid = (c, h) => {
  const v = Array.from({ length: 11 }, (_, i) => `M${(i + 1) * 100} 0V${h}`);
  const hz = Array.from({ length: Math.floor((h - 1) / 100) }, (_, i) => `M0 ${(i + 1) * 100}H1200`);
  return `<path d="${[...v, ...hz].join('')}" fill="none" style="stroke:${c.ink}" stroke-width="1" opacity=".06" vector-effect="non-scaling-stroke"/>`;
};

const frame = (c, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${h}" width="1200" height="${h}" aria-hidden="true" focusable="false">
<rect width="1200" height="${h}" style="fill:${c.paper}"/>
${grid(c, h)}
${inner}
</svg>`;

const pick = (palette) => {
  const c = PALETTES[palette];
  if (!c) throw new Error(`blogArt: unknown palette ${palette}`);
  return c;
};

export function headerSvg(motif, tag, palette = 'page') {
  const c = pick(palette);
  if (!HEADERS[motif]) throw new Error(`blogArt: unknown motif ${motif}`);
  return frame(c, 630, `${label(c, 64, 90, tag.toUpperCase())}
<text x="1136" y="94" text-anchor="end" style="font-family:${c.sans};fill:${c.ink}" font-size="42" font-weight="500" letter-spacing="-1">Hune</text>
${HEADERS[motif](c)}`);
}

export function figureSvg(name, tag, palette = 'page') {
  const c = pick(palette);
  if (!FIGURES[name]) throw new Error(`blogArt: unknown figure ${name}`);
  return frame(c, 500, `${label(c, 64, 84, tag.toUpperCase())}
${FIGURES[name](c)}`);
}
