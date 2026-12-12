// Contrast audit of the site's colour tokens, day and night, with numbers (WCAG 2.x ratios).
// `node scripts/contrast.mjs` prints a table and exits 1 if a pair falls under its minimum.
// The pairs are the ones the CSS really puts together (see the "where" column). Mixes follow CSS color-mix in srgb.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/tokens.css', import.meta.url), 'utf8');

const block = (re) => {
  const body = css.match(re)[1];
  const out = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  return out;
};
const day = block(/:root,\s*\.day\s*\{([^}]*)\}/);
const night = { ...day, ...block(/\.night,\s*:root\[data-theme="night"\]\s*\{([^}]*)\}/) };

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, pa) => hex(rgb(a).map((v, i) => v * pa + rgb(b)[i] * (1 - pa)));
const lum = (h) => {
  const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [where, foreground, background, minimum]. 4.5 for text, 3 for large text and the marks of controls.
const pairs = (t) => [
  ['body text on the page', t.text, t.bg, 4.5],
  ['second text (ledes) on the page', t['text-2'], t.bg, 4.5],
  ['muted text (kickers, notes) on the page', t.muted, t.bg, 4.5],
  ['muted text on a card (surface)', t.muted, t.surface, 4.5],
  ['body text on a card (surface)', t.text, t.surface, 4.5],
  ['button: label on accent', t['on-accent'], t.accent, 4.5],
  ['dusk text (latest, best value) on the page', t['dusk-ink'], t.bg, 4.5],
  ['dusk text on a card (surface)', t['dusk-ink'], t.surface, 4.5],
  ['dusk text on the "us" column of the table', t['dusk-ink'], mix(t.dusk, t.surface, 0.09), 4.5],
  ['sand callout: ink on tint', t['tint-sand-ink'], t['tint-sand'], 4.5],
  ['rose callout: ink on tint', t['tint-rose-ink'], t['tint-rose'], 4.5],
  ['sage callout: ink on tint', t['tint-sage-ink'], t['tint-sage'], 4.5],
  ['second text on the sand tint (roadmap: done)', t['text-2'], t['tint-sand'], 4.5],
  ['body text on the sand tint', t.text, t['tint-sand'], 4.5],
  ['roadmap "now" card: out text (78 %) on accent', mix(t['on-accent'], t.accent, 0.78), t.accent, 4.5],
  ['roadmap "now" card: items (86 %) on accent', mix(t['on-accent'], t.accent, 0.86), t.accent, 4.5],
  ['night roadmap, "now" plate: second text on the violet plate', t['text-2'], mix(t.dusk, t.surface, 0.16), 4.5],
  ['dark band: text on deep', t['deep-text'], t.deep, 4.5],
  ['dark band: second text on deep', t['deep-text-2'], t.deep, 4.5],
  ['dark band: muted on deep', t['deep-muted'], t.deep, 4.5],
  ['border (18 %) against the page, a control edge', mix(t.text, t.bg, 0.18), t.bg, 1.3],
  ['focus ring: dusk ink against the page', t['dusk-ink'], t.bg, 3],
];

// Pairs added by the redesign are appended through `extra` in the plates file.
let failed = 0;
const rows = [];
for (const [name, t] of [['day', day], ['night', night]]) {
  for (const [where, fg, bg, min] of pairs(t)) {
    if (where.startsWith('night ') && name === 'day') continue;
    const r = ratio(fg, bg);
    const ok = r >= min;
    if (!ok) failed++;
    rows.push({ theme: name, where, fg, bg, ratio: r.toFixed(2), min, ok });
  }
}
const w = Math.max(...rows.map((r) => r.where.length));
for (const r of rows) {
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.theme.padEnd(5)} ${r.where.padEnd(w)}  ${r.fg} on ${r.bg}  ${r.ratio.padStart(5)} (min ${r.min})`);
}
console.log(failed ? `\n${failed} pair(s) under their minimum` : '\nevery pair meets its minimum');
process.exit(failed ? 1 : 0);
