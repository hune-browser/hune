// The header of each post, as SVG: drawn inline on the card and the post (in the page's colours, day and night),
// and rendered to a 1200 x 630 PNG share card (day colours) by scripts/render-blog.mjs.
// One simple object per post on a faint grid, the post's tag top left, the wordmark top right. No interface mock-ups.

const PALETTES = {
  page: {
    paper: 'var(--b-paper)', ink: 'var(--text)', muted: 'var(--muted)', accent: 'var(--dusk)', sand: 'var(--tint-sand)',
    sans: 'var(--font-sans)', mono: 'var(--font-mono)',
  },
  day: {
    paper: '#F7EFE3', ink: '#2B2118', muted: '#7A6A58', accent: '#E0763A', sand: '#F6E3C8',
    sans: "'Red Hat Display', sans-serif", mono: "'JetBrains Mono', monospace",
  },
};

const MOTIFS = {
  // Arc: the sun at the end of its arc, half under the horizon, on the date Arc stops
  sunset: (c) => `
<path d="M300 440 A300 300 0 0 1 900 440" fill="none" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 16" opacity=".6"/>
<circle cx="300" cy="440" r="9" style="fill:${c.ink}"/>
<path d="M812 440 A88 88 0 0 1 988 440 Z" style="fill:${c.accent}"/>
<path d="M120 440 H1080" style="stroke:${c.ink}" stroke-width="4" stroke-linecap="round"/>
<path d="M836 474 H964 M864 502 H936 M886 530 H914" style="stroke:${c.accent}" stroke-width="7" stroke-linecap="round" opacity=".7"/>
<text x="900" y="590" text-anchor="middle" style="font-family:${c.mono};fill:${c.ink}" font-size="30" font-weight="500" letter-spacing="1">22 DEC 2026</text>`,
  // Hune v1: the top of the mast (the hune), a flag in the wind, over a dune
  mast: (c) => `
<path d="M0 548 C260 528 420 466 600 472 C790 478 930 538 1200 526 V630 H0 Z" style="fill:${c.sand}"/>
<path d="M0 548 C260 528 420 466 600 472 C790 478 930 538 1200 526" fill="none" style="stroke:${c.ink}" stroke-width="3" opacity=".35"/>
<path d="M600 472 V150" style="stroke:${c.ink}" stroke-width="10" stroke-linecap="round"/>
<path d="M546 236 H654 L640 262 H560 Z" style="fill:${c.ink}"/>
<path d="M606 150 C664 146 716 162 770 184 C716 206 664 218 606 216 Z" style="fill:${c.accent}"/>
<path d="M240 214 C330 196 410 206 500 188 M300 270 C376 256 432 264 516 250" fill="none" style="stroke:${c.ink}" stroke-width="3" stroke-linecap="round" opacity=".35"/>`,
};

export const MOTIF_NAMES = Object.keys(MOTIFS);

const grid = (c) => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => `M${i * 100} 0V630`);
  const h = [1, 2, 3, 4, 5, 6].map((i) => `M0 ${i * 100}H1200`);
  return `<path d="${[...v, ...h].join('')}" fill="none" style="stroke:${c.ink}" stroke-width="1" opacity=".06" vector-effect="non-scaling-stroke"/>`;
};

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function headerSvg(motif, tag, palette = 'page') {
  const c = PALETTES[palette];
  const draw = MOTIFS[motif];
  if (!c || !draw) throw new Error(`blogArt: unknown ${c ? 'motif' : 'palette'} ${c ? motif : palette}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" aria-hidden="true" focusable="false">
<rect width="1200" height="630" style="fill:${c.paper}"/>
${grid(c)}
<text x="64" y="90" style="font-family:${c.mono};fill:${c.muted}" font-size="30" font-weight="500" letter-spacing="3">${esc(tag.toUpperCase())}</text>
<text x="1136" y="94" text-anchor="end" style="font-family:${c.sans};fill:${c.ink}" font-size="42" font-weight="500" letter-spacing="-1">Hune</text>
${draw(c)}
</svg>`;
}
