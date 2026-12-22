// The blog's drawings, as SVG, in the page's colours (day and night).
//   headerSvg(motif)         a post's cover (1200 x 630): on its card, at the top of the post, and rendered to the
//                            share card PNG (day colours) by scripts/render-blog.mjs. No text but what the object
//                            itself carries: the post's tag is in the card's text, not on the art.
//   figureSvg(name, tag)     a section figure (1200 x 500), label top left. Real data where there is some.
//
// Covers: one object, large, in a desert scene with its own light per post. A sky gradient, a glow, two dunes, a
// light grain on the scene only (the object stays crisp), light from the top left, a soft shadow cast to the bottom
// right and a contact shadow on the sand. The colours are COVERS below, per motif, day and night; on the page each
// cover carries them as CSS properties that switch with the site's theme, so the PNG and the page are drawn from the
// same values.
//
// Figures: the same faint 100 px grid, one object per drawing built from tiles (radius 40, 4 px ink outline,
// filled with the page colour), 4 px lines, rows as 14 px pills at 15 % ink, a single orange (night: violet)
// accent, labels in JetBrains Mono, figures in Red Hat Display. No interface mock-ups, no sticker outlines.
//
// Arc's logo comes from Arc's own file (public/brands/arc.svg, see THIRD-PARTY-NOTICES.md): its coloured shapes only,
// without the white outline of the file.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { columns } from '../content/compare.js';

const PALETTES = {
  page: {
    paper: 'var(--b-paper)', ink: 'var(--text)', muted: 'var(--muted)', accent: 'var(--dusk)', tile: 'var(--bg)',
    sans: 'var(--font-sans)', mono: 'var(--font-mono)',
    sand: 'var(--tint-sand)', sandInk: 'var(--tint-sand-ink)', rose: 'var(--tint-rose)', roseInk: 'var(--tint-rose-ink)', sage: 'var(--tint-sage)', sageInk: 'var(--tint-sage-ink)',
  },
  day: {
    paper: '#F7EFE3', ink: '#2B2118', muted: '#7A6A58', accent: '#E0763A', tile: '#FBF6EE',
    sans: "'Red Hat Display', sans-serif", mono: "'JetBrains Mono', monospace",
    sand: '#F6E3C8', sandInk: '#7A5A36', rose: '#F5DAD3', roseInk: '#8A4E43', sage: '#E3E6D4', sageInk: '#55613F',
  },
};

// The covers' colours, one light per post so the index never shows two copies of the same scene.
//   calendar (Arc): dusk. Day: light sand under a peach sky, the sun low; night: an orange horizon, stars.
//   tabs: early morning. Day: a cool mist from sage to paper white, pale sage sand, a long diagonal light from the
//   top left; night: a blue night, the light turned to moonlight, stars.
//   crossing (Chrome to Hune): high morning. Day: a pale gold sky over warm sand, the sun high on the right; night: a
//   deep teal sky, a low moon-white glow, stars.
// Panels (p1 to p3) are the three tints of .da/tokens.css by day, lifted a little at night so they read on the
// dark sand. Shadows and grain carry their opacity; `beam` is the diagonal light (transparent where there is none).
const DUSK_PANELS = {
  day: { p1: '#F6E3C8', p1ink: '#7A5A36', p2: '#F5DAD3', p2ink: '#8A4E43', p3: '#E3E6D4', p3ink: '#55613F' },
  night: { p1: '#30271F', p1ink: '#E2BE8C', p2: '#3B2A30', p2ink: '#EDB1A5', p3: '#2A3228', p3ink: '#BCCD9B' },
};
const COVERS = {
  calendar: {
    day: {
      sky1: '#F4D3BC', sky2: '#F9E5D3', sky3: '#FDF2E5', glow: 'rgba(242,158,104,.42)', glow2: 'rgba(236,170,158,.42)',
      sun1: '#F8BC86', sun2: '#EC8850', halo: 'rgba(244,160,100,.55)', stars: '0', beam: 'rgba(255,255,255,0)',
      dune1: '#EFD1AC', dune2: '#E6BF93', dune3: '#D6A674', shadow: 'rgba(92,56,26,.34)', contact: 'rgba(92,56,26,.42)', grain: 'rgba(74,46,22,.09)',
      accent: '#E0763A', tile: '#FFFBF5', rim: 'rgba(255,255,255,.85)', ...DUSK_PANELS.day,
    },
    night: {
      sky1: '#05050A', sky2: '#0D0C17', sky3: '#271C2A', glow: 'rgba(196,104,70,.34)', glow2: 'rgba(110,84,150,.40)',
      sun1: '#D9805A', sun2: '#8E4458', halo: 'rgba(196,104,70,.42)', stars: '1', beam: 'rgba(255,255,255,0)',
      dune1: '#2A2333', dune2: '#1F1A28', dune3: '#14111A', shadow: 'rgba(0,0,0,.62)', contact: 'rgba(0,0,0,.7)', grain: 'rgba(255,240,225,.05)',
      accent: '#A99BE6', tile: '#3E3546', rim: 'rgba(255,255,255,.16)', ...DUSK_PANELS.night,
    },
  },
  crossing: {
    day: {
      sky1: '#D5E3E6', sky2: '#F1E9D3', sky3: '#FBF1DD', glow: 'rgba(255,226,160,.7)', glow2: 'rgba(214,226,214,.55)',
      sun1: '#FFE3A8', sun2: '#F2B96A', halo: 'rgba(255,214,140,.6)', stars: '0', beam: 'rgba(255,255,255,0)',
      dune1: '#EBD6AE', dune2: '#E0C493', dune3: '#CDA66C', shadow: 'rgba(86,58,24,.32)', contact: 'rgba(86,58,24,.40)', grain: 'rgba(74,50,22,.09)',
      accent: '#E0763A', tile: '#FFFBF3', rim: 'rgba(255,255,255,.88)', ...DUSK_PANELS.day,
    },
    night: {
      sky1: '#040A0E', sky2: '#0A1A20', sky3: '#16302F', glow: 'rgba(120,170,160,.26)', glow2: 'rgba(110,100,170,.28)',
      sun1: '#DCE8E4', sun2: '#9FB8B4', halo: 'rgba(160,200,196,.30)', stars: '1', beam: 'rgba(255,255,255,0)',
      dune1: '#1C2A2D', dune2: '#142022', dune3: '#0B1315', shadow: 'rgba(0,0,0,.62)', contact: 'rgba(0,0,0,.7)', grain: 'rgba(230,245,240,.05)',
      accent: '#A99BE6', tile: '#2F3B40', rim: 'rgba(255,255,255,.16)', ...DUSK_PANELS.night,
    },
  },
  tabs: {
    day: {
      sky1: '#BFD3D7', sky2: '#DCE5DE', sky3: '#F6F3EA', glow: 'rgba(255,250,230,.9)', glow2: 'rgba(160,192,206,.55)',
      sun1: '#FFFFFF', sun2: '#FFFFFF', halo: 'rgba(255,255,255,0)', stars: '0', beam: 'rgba(255,252,236,.78)',
      dune1: '#E4E2CE', dune2: '#D0D3B8', dune3: '#AEB896', shadow: 'rgba(38,58,60,.30)', contact: 'rgba(38,58,60,.40)', grain: 'rgba(30,48,52,.08)',
      accent: '#E0763A', tile: '#FFFDF8', rim: 'rgba(255,255,255,.9)', ...DUSK_PANELS.day,
    },
    night: {
      sky1: '#03060B', sky2: '#0A1521', sky3: '#172B3B', glow: 'rgba(96,140,180,.30)', glow2: 'rgba(110,104,176,.30)',
      sun1: '#FFFFFF', sun2: '#FFFFFF', halo: 'rgba(255,255,255,0)', stars: '1', beam: 'rgba(186,210,255,.13)',
      dune1: '#1D2733', dune2: '#151D28', dune3: '#0C121A', shadow: 'rgba(0,0,0,.62)', contact: 'rgba(0,0,0,.7)', grain: 'rgba(225,238,255,.05)',
      accent: '#A99BE6', tile: '#343A4C', rim: 'rgba(255,255,255,.16)', ...DUSK_PANELS.night,
    },
  },
};
const KEYS = Object.keys(COVERS.calendar.day);
const props = (set) => KEYS.map((k) => `--cv-${k}:${set[k]}`).join(';');
// On the page: the night values follow the site's theme (data-theme on <html>, or the system's dark mode). Each
// motif has its own class, so two covers on one page (the index) keep their own light.
const coverCss = (motif) => {
  const { day, night } = COVERS[motif];
  const c = `.b-cv-${motif}`;
  return `${c}{${props(day)}}:root[data-theme="night"] ${c},.night ${c}{${props(night)}}@media (prefers-color-scheme:dark){:root:not([data-theme="day"]) ${c}{${props(night)}}}`;
};
const coverColours = (motif, palette) => (palette === 'page' ? Object.fromEntries(KEYS.map((k) => [k, `var(--cv-${k})`])) : COVERS[motif][palette]);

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

// The parts every figure is built from
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tile = (c, x, y, w, h, fill = c.tile, stroke = c.ink) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="40" style="fill:${fill};stroke:${stroke}" stroke-width="4"/>`;
// Arc's colours need a light ground: the tiles that hold its mark keep the day colours at night too, like paper
const PAPER = { tile: '#FBF6EE', ink: '#2B2118' };
const pill = (c, x, y, w, hot = false) => `<rect x="${x}" y="${y - 7}" width="${w}" height="14" rx="7" style="fill:${hot ? c.accent : c.ink}" opacity="${hot ? 1 : 0.15}"/>`;
const tick = (c, cx, cy, hot = false) => `<circle cx="${cx}" cy="${cy}" r="15" style="fill:${hot ? c.accent : c.ink}"/><path d="M${cx - 6.5} ${cy + 0.5} L${cx - 1.5} ${cy + 5.5} L${cx + 7} ${cy - 5}" fill="none" style="stroke:${c.tile}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const open = (c, cx, cy, hot = false) => `<circle cx="${cx}" cy="${cy}" r="13" fill="none" style="stroke:${hot ? c.accent : c.ink}" stroke-width="4" stroke-dasharray="5 6" opacity="${hot ? 1 : 0.5}"/>`;
const text = (c, x, y, t, { size = 30, anchor = 'middle', color = c.muted, font = c.mono, weight = 500, spacing = 3 } = {}) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" style="font-family:${font};fill:${color}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}">${esc(String(t))}</text>`;
// A crescent, for a sleeping tab
const moon = (cx, cy, r, fill, opacity = 1) => `<path d="M${cx + r * 0.3} ${cy - r} a${r} ${r} 0 1 0 ${r * 0.7} ${r * 1.4} a${r * 0.8} ${r * 0.8} 0 0 1 -${r * 0.7} -${r * 1.4} Z" style="fill:${fill}" opacity="${opacity}"/>`;
// A folder glyph, 22 x 17, top left at x, y
const folder = (x, y, fill, opacity = 1) => `<path d="M${x} ${y + 2} a2 2 0 0 1 2 -2 h6 l3 3 h9 a2 2 0 0 1 2 2 v10 a2 2 0 0 1 -2 2 h-18 a2 2 0 0 1 -2 -2 z" style="fill:${fill}" opacity="${opacity}"/>`;

// The browsers on the compare page, by engine (content/compare.js)
const byEngine = (e) => columns.filter((col) => col.engine === e);
export const engineCounts = () => ({ chromium: byEngine('Chromium').length, gecko: byEngine('Gecko').length });

// ---------- Covers ----------

// The scene: sky, stars (night), glow, an optional sun or diagonal light, two dunes, then grain over all of it
const scene = (k, id, { glow = [600, 320], sun = null, beam = false, back = 'M0 470 C 180 440, 360 446, 560 468 S 940 430, 1200 452 V630 H0 Z', front = 'M0 540 C 240 500, 480 512, 700 534 S 1040 560, 1200 520 V630 H0 Z' } = {}) => `<defs>
<linearGradient id="${id}-beam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:${k.beam}"/><stop offset=".7" style="stop-color:${k.beam};stop-opacity:.35"/><stop offset="1" style="stop-color:${k.beam};stop-opacity:0"/></linearGradient>
<filter id="${id}-haze" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="26"/></filter>
<linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${k.sky1}"/><stop offset=".6" style="stop-color:${k.sky2}"/><stop offset="1" style="stop-color:${k.sky3}"/></linearGradient>
<radialGradient id="${id}-glow"><stop offset="0" style="stop-color:${k.glow}"/><stop offset="1" style="stop-color:${k.glow};stop-opacity:0"/></radialGradient>
<radialGradient id="${id}-glow2"><stop offset="0" style="stop-color:${k.glow2}"/><stop offset="1" style="stop-color:${k.glow2};stop-opacity:0"/></radialGradient>
<radialGradient id="${id}-halo"><stop offset=".45" style="stop-color:${k.halo}"/><stop offset="1" style="stop-color:${k.halo};stop-opacity:0"/></radialGradient>
<linearGradient id="${id}-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${k.sun1}"/><stop offset="1" style="stop-color:${k.sun2}"/></linearGradient>
<linearGradient id="${id}-dune" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${k.dune2}"/><stop offset="1" style="stop-color:${k.dune3}"/></linearGradient>
<filter id="${id}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3 1.9" result="n"/><feFlood style="flood-color:${k.grain}" result="f"/><feComposite in="f" in2="n" operator="in"/></filter>
<filter id="${id}-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="${id}-lift" x="-40%" y="-40%" width="180%" height="190%">
<feGaussianBlur in="SourceAlpha" stdDeviation="22"/><feOffset dx="18" dy="30" result="o1"/><feFlood style="flood-color:${k.shadow}"/><feComposite in2="o1" operator="in" result="s1"/>
<feGaussianBlur in="SourceAlpha" stdDeviation="3.5"/><feOffset dx="2" dy="4" result="o2"/><feFlood style="flood-color:${k.shadow}"/><feComposite in2="o2" operator="in" result="s2"/>
<feMerge><feMergeNode in="s1"/><feMergeNode in="s2"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
</defs>
<rect width="1200" height="630" fill="url(#${id}-sky)"/>
<g style="opacity:calc(${k.stars} * .8)">${[[140, 70, 1.6], [262, 152, 1.1], [420, 58, 1.3], [980, 92, 1.7], [1084, 196, 1.1], [858, 40, 1.2], [70, 232, 1], [1150, 62, 1.3], [700, 46, 1], [560, 130, 0.9], [330, 260, 0.9]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#F3EADF"/>`).join('')}</g>
<ellipse cx="${glow[0]}" cy="${glow[1]}" rx="600" ry="400" fill="url(#${id}-glow)"/>
<ellipse cx="${glow[0] - 420}" cy="${glow[1] - 190}" rx="440" ry="270" fill="url(#${id}-glow2)"/>
${sun ? `<circle cx="${sun[0]}" cy="${sun[1]}" r="${sun[2] * 1.9}" fill="url(#${id}-halo)"/><circle cx="${sun[0]}" cy="${sun[1]}" r="${sun[2]}" fill="url(#${id}-sun)"/>` : ''}
${beam ? `<g filter="url(#${id}-haze)"><path d="M-160 -60 H230 L1010 640 H560 Z" fill="url(#${id}-beam)"/><path d="M330 -60 H420 L1180 640 H1050 Z" fill="url(#${id}-beam)" opacity=".7"/></g>` : ''}
<path d="${back}" style="fill:${k.dune1}"/>
<path d="M${back.slice(1).split(' V')[0]}" fill="none" stroke="#FFFFFF" stroke-opacity=".22" stroke-width="2"/>
<path d="${front}" fill="url(#${id}-dune)"/>
<rect width="1200" height="630" filter="url(#${id}-grain)"/>`;

// A soft contact shadow on the sand
const contact = (k, id, cx, cy, rx, ry = 20) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" style="fill:${k.contact}" filter="url(#${id}-soft)"/>`;

// Arc: a desk calendar at 22 December 2026, Arc's mark on its page, the sun going down behind the dunes.
// The calendar is paper in both themes (Arc's colours need a light ground).
const CAL = { top: '#FFFCF7', bottom: '#F2E6D5', edge: '#E6D5BE', edge2: '#D5C0A3', band1: '#41322A', band2: '#271D16', ring1: '#1A140F', ring2: '#77675A' };
const calendar = (k) => {
  const id = 'cv-cal';
  const x = 300; const y = 104; const w = 372; const h = 436; const r = 36; const bandH = 92;
  return `${scene(k, id, {
    glow: [860, 430], sun: [880, 486, 176],
    back: 'M0 488 C 260 458, 560 466, 800 486 S 1080 476, 1200 470 V630 H0 Z',
    front: 'M0 556 C 240 516, 470 528, 690 550 S 1040 574, 1200 534 V630 H0 Z',
  })}
<defs>
<linearGradient id="${id}-paper" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="${CAL.top}"/><stop offset="1" stop-color="${CAL.bottom}"/></linearGradient>
<linearGradient id="${id}-band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${CAL.band1}"/><stop offset="1" stop-color="${CAL.band2}"/></linearGradient>
<linearGradient id="${id}-ring" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${CAL.ring1}"/><stop offset=".38" stop-color="${CAL.ring2}"/><stop offset="1" stop-color="${CAL.ring1}"/></linearGradient>
<linearGradient id="${id}-curl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#ECDFCC"/><stop offset="1" stop-color="#C9B193"/></linearGradient>
</defs>
${contact(k, id, x + w / 2 + 24, y + h + 20, w * 0.62)}
<g transform="rotate(-3 ${x + w / 2} ${y + h / 2})" filter="url(#${id}-lift)">
<rect x="${x + 14}" y="${y + 18}" width="${w}" height="${h}" rx="${r}" fill="${CAL.edge2}"/>
<rect x="${x + 7}" y="${y + 9}" width="${w}" height="${h}" rx="${r}" fill="${CAL.edge}"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#${id}-paper)"/>
<path d="M${x} ${y + r} a${r} ${r} 0 0 1 ${r} -${r} H${x + w - r} a${r} ${r} 0 0 1 ${r} ${r} V${y + bandH} H${x} Z" fill="url(#${id}-band)"/>
<path d="M${x + r} ${y + 1.5} H${x + w - r}" stroke="#FFFFFF" stroke-opacity=".2" stroke-width="2" stroke-linecap="round"/>
<path d="M${x} ${y + bandH + 1} H${x + w}" stroke="#000000" stroke-opacity=".12" stroke-width="2"/>
<text x="${x + w / 2}" y="${y + bandH / 2 + 12}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="500" font-size="34" letter-spacing="5" fill="#FBF6EE">22 DEC 2026</text>
${[x + w * 0.27, x + w * 0.73].map((cx) => `<rect x="${cx - 9}" y="${y - 30}" width="18" height="56" rx="9" fill="url(#${id}-ring)"/><circle cx="${cx}" cy="${y + 18}" r="6" fill="#120D09"/>`).join('')}
${arc(x + w / 2, y + bandH + (h - bandH) / 2 + 2, 226)}
<path d="M${x + w} ${y + h - 72} V${y + h - r} a${r} ${r} 0 0 1 -${r} ${r} H${x + w - 72} Z" fill="url(#${id}-paper)"/>
<path d="M${x + w} ${y + h - 72} C ${x + w - 30} ${y + h - 64}, ${x + w - 58} ${y + h - 50}, ${x + w - 72} ${y + h} C ${x + w - 46} ${y + h - 30}, ${x + w - 22} ${y + h - 52}, ${x + w} ${y + h - 72} Z" fill="url(#${id}-curl)"/>
</g>`;
};

// Tabs: loose tabs drift in from the left and settle into a space; two more spaces stand behind it.
// The front space shows Essentials, an open folder, the selected tab, sleeping tabs (moons) and the space switcher.
const space = (k, x, y, w, h, fill, ink, detail) => {
  const r = 30;
  const face = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" style="fill:${fill};stroke:${k.rim}" stroke-width="1" stroke-opacity=".5"/><path d="M${x + r} ${y + 1.5} H${x + w - r}" style="stroke:${k.rim}" stroke-width="2" stroke-linecap="round"/>`;
  if (!detail) return face;
  const px = x + 28; const pw = w - 56; const ew = (pw - 24) / 3;
  const ess = [0, 1, 2].map((i) => `<rect x="${px + i * (ew + 12)}" y="${y + 30}" width="${ew}" height="58" rx="16" style="fill:${k.tile}"/><circle cx="${px + i * (ew + 12) + ew / 2}" cy="${y + 59}" r="11" style="fill:${ink}" opacity="${i === 0 ? 0.9 : 0.4}"/>`).join('');
  const rows = [
    [0, 0.54, 'folder'], [26, 0.5, 'sel'], [26, 0.38], [26, 0.44, 'sleep'], [0, 0.58], [0, 0.34, 'sleep'],
  ].map(([ind, len, kind], i) => {
    const ry = y + 126 + i * 47; const cx = px + ind + 10;
    const mark = kind === 'folder' ? folder(cx - 11, ry - 8, ink) : kind === 'sleep' ? moon(cx, ry, 8.5, ink, 0.8) : `<circle cx="${cx}" cy="${ry}" r="8" style="fill:${kind === 'sel' ? k.accent : ink}" opacity="${kind === 'sel' ? 1 : 0.75}"/>`;
    const sel = kind === 'sel' ? `<rect x="${px + ind - 10}" y="${ry - 21}" width="${pw - ind + 10}" height="42" rx="13" style="fill:${k.tile}"/>` : '';
    return `${sel}${mark}<rect x="${cx + 22}" y="${ry - 6}" width="${pw * len}" height="12" rx="6" style="fill:${ink}" opacity="${kind === 'sleep' ? 0.25 : kind === 'sel' ? 0.8 : 0.5}"/>`;
  }).join('');
  const sw = [0, 1, 2].map((i) => `<circle cx="${x + w / 2 - 22 + i * 22}" cy="${y + h - 30}" r="${i === 0 ? 7 : 5}" style="fill:${ink}" opacity="${i === 0 ? 0.95 : 0.35}"/>`).join('');
  return `${face}${ess}${rows}${sw}`;
};
const tabs = (k) => {
  const id = 'cv-tabs';
  const x = 584; const y = 100; const w = 310; const h = 446;
  // Loose tabs: centre x, y, angle, length, which tint; the nearest leaves a dotted trail
  const loose = [[262, 176, -16, 90, 2], [342, 266, 10, 112, 1], [250, 362, -8, 80, 3], [366, 440, 18, 96, 1], [470, 200, -24, 64, 3]];
  const tint = (n) => [[k.p1, k.p1ink], [k.p2, k.p2ink], [k.p3, k.p3ink]][n - 1];
  return `${scene(k, id, { glow: [300, 150], beam: true })}
${contact(k, id, x + w / 2 + 50, y + h + 14, 280)}
<g filter="url(#${id}-lift)">
${loose.map(([cx, cy, a, len, n]) => { const [f, ink] = tint(n); return `<g transform="rotate(${a} ${cx} ${cy})"><rect x="${cx - len / 2 - 26}" y="${cy - 22}" width="${len + 52}" height="44" rx="15" style="fill:${f}"/><path d="M${cx - len / 2 - 11} ${cy - 20.5} H${cx + len / 2 + 11}" style="stroke:${k.rim}" stroke-width="1.5" stroke-linecap="round"/><circle cx="${cx - len / 2 - 4}" cy="${cy}" r="7.5" style="fill:${ink}" opacity=".75"/><rect x="${cx - len / 2 + 12}" y="${cy - 5}" width="${len - 12}" height="10" rx="5" style="fill:${ink}" opacity=".45"/></g>`; }).join('')}
<g transform="translate(118 -46) rotate(5 ${x + w / 2} ${y + h / 2})">${space(k, x, y, w, h, k.p3, k.p3ink, false)}</g>
<g transform="translate(60 -22) rotate(2.5 ${x + w / 2} ${y + h / 2})">${space(k, x, y, w, h, k.p2, k.p2ink, false)}</g>
${space(k, x, y, w, h, k.p1, k.p1ink, true)}
</g>
<path d="M514 236 C 536 230, 552 228, 570 230" fill="none" style="stroke:${k.accent}" stroke-width="6" stroke-linecap="round" stroke-dasharray="0.5 12"/>`;
};

// Crossing: a row of loose tabs climbs a dotted path from the left dune and reaches a tile that carries Hune's mark.
const crossing = (k) => {
  const id = 'cv-cross';
  const x = 704; const y = 136; const w = 330; const h = 330; const r = 70;
  const tint = (n) => [[k.p1, k.p1ink], [k.p2, k.p2ink], [k.p3, k.p3ink]][n - 1];
  // centre x, y, angle, length, tint
  const row = [[120, 410, -12, 70, 1], [226, 352, -8, 86, 2], [336, 306, -4, 70, 3], [446, 276, -1, 96, 1], [552, 262, 2, 64, 2]];
  return `${scene(k, id, {
    glow: [820, 280], sun: [1040, 120, 66],
    back: 'M0 480 C 220 446, 480 452, 700 476 S 1000 452, 1200 470 V630 H0 Z',
    front: 'M0 550 C 250 512, 500 524, 720 546 S 1040 568, 1200 530 V630 H0 Z',
  })}
${contact(k, id, x + w / 2 + 20, y + h + 22, w * 0.7)}
<path d="M80 440 C 220 360, 380 300, 560 268 S 660 250, 690 262" fill="none" style="stroke:${k.accent}" stroke-width="6" stroke-linecap="round" stroke-dasharray="0.5 13"/>
<g filter="url(#${id}-lift)">
${row.map(([cx, cy, a, len, n]) => { const [f, ink] = tint(n); return `<g transform="rotate(${a} ${cx} ${cy})"><rect x="${cx - len / 2 - 26}" y="${cy - 22}" width="${len + 52}" height="44" rx="15" style="fill:${f}"/><path d="M${cx - len / 2 - 11} ${cy - 20.5} H${cx + len / 2 + 11}" style="stroke:${k.rim}" stroke-width="1.5" stroke-linecap="round"/><circle cx="${cx - len / 2 - 4}" cy="${cy}" r="7.5" style="fill:${ink}" opacity=".75"/><rect x="${cx - len / 2 + 12}" y="${cy - 5}" width="${len - 12}" height="10" rx="5" style="fill:${ink}" opacity=".45"/></g>`; }).join('')}
<g transform="rotate(2 ${x + w / 2} ${y + h / 2})">
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" style="fill:${k.tile};stroke:${k.rim}" stroke-width="1" stroke-opacity=".5"/>
<path d="M${x + r} ${y + 1.5} H${x + w - r}" style="stroke:${k.rim}" stroke-width="2" stroke-linecap="round"/>
${hune({ ink: k.p1ink }, x + w / 2, y + h / 2, 190)}
</g>
</g>`;
};

const HEADERS = { calendar, tabs, crossing };

// ---------- Figures ----------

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
  // What crosses and what stays: two tiles, ticks and dotted circles; the first thing left behind (cookies) marked
  carry: (c) => [['COMES OVER', 255, tick, 6], ['STAYS BEHIND', 655, open, 3]].map(([name, x, mark, n], k) => `${tile(c, x, 110, 290, 350)}
${text(c, x + 40, 166, name, { anchor: 'start', size: 26 })}
${Array.from({ length: n }, (_, i) => { const y = 214 + i * 40; const hot = k === 1 && i === 0; return `${mark(c, x + 56, y, hot)}${pill(c, x + 92, y, [150, 120, 160, 100, 140, 110, 130][(i + k * 2) % 7], hot)}`; }).join('')}`).join(''),
  // Tabs from a strip to Hune's list: pinned stay pinned, a named group becomes a folded folder, the rest asleep
  groups: (c) => {
    const strip = [[0, 'pin'], [1, 'pin'], [2, 'g'], [3, 'g'], [4, 't'], [5, 't'], [6, 't']].map(([i, kind]) => {
      const x = 106 + i * 48;
      return `<rect x="${x}" y="250" width="${kind === 'pin' ? 38 : 42}" height="44" rx="14" style="fill:${kind === 'g' ? c.sand : c.tile};stroke:${c.ink}" stroke-width="3" opacity="${kind === 't' ? 0.7 : 1}"/><circle cx="${x + (kind === 'pin' ? 19 : 21)}" cy="272" r="7" style="fill:${kind === 'g' ? c.sandInk : c.ink}" opacity=".6"/>`;
    }).join('');
    const bar = `<path d="M202 234 H298" style="stroke:${c.sandInk}" stroke-width="6" stroke-linecap="round"/>`;
    const lines = [[0, 'pin'], [1, 'pin'], [2, 'folder'], [3, 'sleep'], [4, 'sleep'], [5, 'sleep']].map(([i, kind]) => {
      const y = 176 + i * 42; const x = 740;
      const mark = kind === 'folder' ? folder(x, y - 8, c.sandInk) : kind === 'sleep' ? moon(x + 10, y, 8, c.ink, 0.6) : `<circle cx="${x + 10}" cy="${y}" r="8" style="fill:${c.ink}" opacity=".8"/>`;
      return `${mark}<rect x="${x + 38}" y="${y - 6}" width="${[150, 120, 140, 160, 110, 130][i]}" height="12" rx="6" style="fill:${kind === 'folder' ? c.sandInk : c.ink}" opacity="${kind === 'sleep' ? 0.25 : 0.55}"/>`;
    }).join('');
    return `${tile(c, 80, 110, 400, 340)}${bar}${strip}
${text(c, 280, 340, 'PINNED, GROUP, TABS', { size: 16, spacing: 2 })}
<path d="M520 280 H600" style="stroke:${c.accent}" stroke-width="8" stroke-linecap="round"/><path d="M578 256 L604 280 L578 304" fill="none" style="stroke:${c.accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
${tile(c, 650, 110, 470, 340)}${lines}
${text(c, 885, 424, 'PINNED, FOLDED FOLDER, ASLEEP', { size: 16, spacing: 2, color: c.accent })}`;
  },
  // A pile of tabs, then the same tabs in three spaces: one strip squeezed to slivers and a heap, against three
  // columns with a folder each, a few tabs and the ones asleep. The tab you were looking for is orange in both.
  pile: (c) => {
    const strip = Array.from({ length: 28 }, (_, i) => `<rect x="${112 + i * 15.4}" y="146" width="13" height="28" rx="5" style="fill:${c.ink}" opacity="${i % 3 ? 0.14 : 0.24}"/>`).join('');
    const heap = [[170, 236, -9, 150], [300, 224, 6, 120], [400, 250, -4, 110], [200, 282, 12, 130], [340, 296, -14, 150], [452, 300, 8, 70], [160, 336, -3, 110], [270, 346, 5, 160], [420, 352, -10, 100], [210, 396, 9, 120], [350, 402, -6, 140], [460, 404, 15, 60]];
    const heaped = heap.map(([x, y, a, w], i) => `<g transform="rotate(${a} ${x} ${y})"><rect x="${x - w / 2}" y="${y - 15}" width="${w}" height="30" rx="11" style="fill:${c.tile};stroke:${c.ink}" stroke-width="3" ${i === 7 ? '' : 'opacity=".9"'}/><rect x="${x - w / 2 + 12}" y="${y - 4}" width="${w - 24}" height="8" rx="4" style="fill:${i === 7 ? c.accent : c.ink}" opacity="${i === 7 ? 1 : 0.2}"/></g>`).join('');
    const cols = [['WORK', c.sand, c.sandInk], ['HOME', c.rose, c.roseInk], ['RESEARCH', c.sage, c.sageInk]].map(([name, fill, ink], j) => {
      const x = 690 + j * 142;
      const rows = [[0, 'f'], [18, j === 0 ? 'hot' : 't'], [18, 't'], [18, 's'], [0, 's']].map(([ind, kind], i) => {
        const y = 222 + i * 40;
        const mark = kind === 'f' ? folder(x + 14 + ind, y - 8, ink) : kind === 's' ? moon(x + 25 + ind, y, 8, ink, 0.6) : `<circle cx="${x + 25 + ind}" cy="${y}" r="7" style="fill:${kind === 'hot' ? c.accent : ink}"/>`;
        return `${mark}<rect x="${x + 44 + ind}" y="${y - 5}" width="${70 - ind}" height="10" rx="5" style="fill:${kind === 'hot' ? c.accent : ink}" opacity="${kind === 's' ? 0.3 : kind === 'hot' ? 1 : 0.55}"/>`;
      }).join('');
      return `<rect x="${x}" y="150" width="128" height="264" rx="22" style="fill:${fill}"/>${text(c, x + 64, 186, name, { size: 15, color: ink, spacing: 1.5 })}${rows}`;
    }).join('');
    return `${tile(c, 80, 110, 470, 340)}${strip}${heaped}
<path d="M576 280 H632" style="stroke:${c.accent}" stroke-width="8" stroke-linecap="round"/><path d="M612 258 L636 280 L612 302" fill="none" style="stroke:${c.accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
${tile(c, 660, 110, 470, 340)}${cols}`;
  },
  // Spaces: Essentials above, shared by all three; each space its colour, a folder, its tabs; one keeps its own cookies
  spaces: (c) => {
    const sp = [['WORK', c.sand, c.sandInk, 150], ['HOME', c.rose, c.roseInk, 470], ['RESEARCH', c.sage, c.sageInk, 790]];
    const ess = [0, 1, 2].map((i) => `<rect x="${530 + i * 52}" y="126" width="40" height="40" rx="12" style="fill:${c.tile};stroke:${c.ink}" stroke-width="3"/><circle cx="${550 + i * 52}" cy="146" r="7" style="fill:${c.ink}" opacity=".5"/>`).join('');
    const lines = sp.map(([, , , x]) => `<path d="M600 176 C 600 196, ${x + 130} 196, ${x + 130} 224" fill="none" style="stroke:${c.ink}" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round" opacity=".45"/>`).join('');
    const spaces = sp.map(([name, fill, ink, x], j) => {
      const rows = [[0, 'f'], [22, j === 0 ? 'hot' : 't'], [22, 't'], [0, 's']].map(([ind, kind], i) => {
        const y = 300 + i * 34;
        const mark = kind === 'f' ? folder(x + 26 + ind, y - 8, ink) : kind === 's' ? moon(x + 37 + ind, y, 8, ink, 0.6) : `<circle cx="${x + 37 + ind}" cy="${y}" r="7" style="fill:${kind === 'hot' ? c.accent : ink}"/>`;
        return `${mark}<rect x="${x + 58 + ind}" y="${y - 5}" width="${[130, 110, 140, 90][i] - ind}" height="10" rx="5" style="fill:${ink}" opacity="${kind === 's' ? 0.3 : 0.55}"/>`;
      }).join('');
      const own = j === 0 ? `<rect x="${x + 26}" y="424" width="150" height="30" rx="15" fill="none" style="stroke:${c.accent}" stroke-width="3"/>${text(c, x + 101, 444, 'OWN COOKIES', { size: 13, color: c.accent, spacing: 1.5 })}` : '';
      return `<rect x="${x}" y="226" width="260" height="${j === 0 ? 248 : 196}" rx="32" style="fill:${fill};stroke:${c.ink}" stroke-width="4"/><circle cx="${x + 38}" cy="262" r="9" style="fill:${ink}"/>${text(c, x + 58, 269, name, { anchor: 'start', size: 18, color: ink, spacing: 2 })}${rows}${own}`;
    }).join('');
    return `${text(c, 506, 154, 'ESSENTIALS', { anchor: 'end', size: 18, spacing: 2 })}${ess}${lines}${spaces}`;
  },
  // A tab goes to sleep and comes back: the same page, the same scroll position, the same half-typed field
  sleep: (c) => {
    const page = (x, asleep) => {
      const o = asleep ? 0.35 : 1;
      return `${tile(c, x, 110, 250, 290)}
<g opacity="${o}">${[0, 1, 2, 3].map((i) => pill(c, x + 34, 164 + i * 30, [150, 120, 160, 100][i])).join('')}
<rect x="${x + 34}" y="${296}" width="170" height="44" rx="12" fill="none" style="stroke:${c.ink}" stroke-width="3"/>
<rect x="${x + 50}" y="${312}" width="78" height="12" rx="6" style="fill:${c.ink}" opacity=".55"/><path d="M${x + 138} 308 V328" style="stroke:${c.accent}" stroke-width="3" stroke-linecap="round"/>
<rect x="${x + 222}" y="150" width="6" height="210" rx="3" style="fill:${c.ink}" opacity=".12"/><rect x="${x + 222}" y="226" width="6" height="56" rx="3" style="fill:${c.ink}" opacity=".6"/></g>
${asleep ? `<circle cx="${x + 206}" cy="${152}" r="26" style="fill:${c.accent}"/>${moon(x + 204, 152, 13, c.tile)}` : ''}`;
    };
    const arrow = (x) => `<path d="M${x} 255 H${x + 64}" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round" opacity=".5"/><path d="M${x + 50} 243 L${x + 66} 255 L${x + 50} 267" fill="none" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".5"/>`;
    return `${page(130, false)}${arrow(410)}${page(505, true)}${arrow(785)}${page(880, false)}
${text(c, 255, 448, 'OPEN', { size: 20, spacing: 2 })}${text(c, 630, 448, 'ASLEEP', { size: 20, spacing: 2, color: c.accent })}${text(c, 1005, 448, 'BACK, AS YOU LEFT IT', { size: 20, spacing: 2 })}`;
  },
};

export const MOTIF_NAMES = Object.keys(HEADERS);
export const FIGURE_NAMES = Object.keys(FIGURES);

const grid = (c, h) => {
  const v = Array.from({ length: 11 }, (_, i) => `M${(i + 1) * 100} 0V${h}`);
  const hz = Array.from({ length: Math.floor((h - 1) / 100) }, (_, i) => `M0 ${(i + 1) * 100}H1200`);
  return `<path d="${[...v, ...hz].join('')}" fill="none" style="stroke:${c.ink}" stroke-width="1" opacity=".06" vector-effect="non-scaling-stroke"/>`;
};

const pick = (palette) => {
  const c = PALETTES[palette];
  if (!c) throw new Error(`blogArt: unknown palette ${palette}`);
  return c;
};

// palette 'page' (the site's theme, day or night) or 'day' (the share card). The cover fills its box (slice), so a
// box of another shape crops the scene's edges, never the object, which stays in the middle 60 %.
export function headerSvg(motif, palette = 'page') {
  if (!HEADERS[motif]) throw new Error(`blogArt: unknown motif ${motif}`);
  if (palette !== 'page' && !COVERS[motif][palette]) throw new Error(`blogArt: unknown palette ${palette}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="b-cv b-cv-${motif}" viewBox="0 0 1200 630" width="1200" height="630" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
${palette === 'page' ? `<style>${coverCss(motif)}</style>` : ''}
${HEADERS[motif](coverColours(motif, palette))}
</svg>`;
}

export function figureSvg(name, tag, palette = 'page') {
  const c = pick(palette);
  if (!FIGURES[name]) throw new Error(`blogArt: unknown figure ${name}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 500" width="1200" height="500" aria-hidden="true" focusable="false">
<rect width="1200" height="500" style="fill:${c.paper}"/>
${grid(c, 500)}
${text(c, 64, 84, tag.toUpperCase(), { anchor: 'start' })}
${FIGURES[name](c)}
</svg>`;
}
