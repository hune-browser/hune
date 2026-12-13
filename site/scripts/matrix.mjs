// Builds the showcase stages from the Windows test run's docs-matrix artifact (hune/qa-media.ts):
//   node scripts/matrix.mjs <artifact folder>   (the folder holding qa-docs-matrix.json and shots/docs-media)
// Writes public/media/m/<theme>-<state>.webp and content/matrix.json (states, click rectangles in percent, controls).
// The space card stills (m-<theme>-edit-*.png) are first replaced by the ones docs-video grabs from the screen, as its loops
// are (gecko/hune/ci/loops.ts copies them to <out>/stills): a screenshot misses the card's backdrop blur.
// The loops themselves (public/media/loops/<theme>-<step>.*) come from gecko/hune/ci/loops.ts.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from "sharp";

const dir = process.argv[2];
const j = JSON.parse(readFileSync(join(dir, 'qa-docs-matrix.json'), 'utf8')).details.matrix;
const shots = join(dir, 'shots', 'docs-media');
const out = new URL('../public/media/m/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(out, { recursive: true });

const day = j.day;
const has = (n) => day[n] && existsSync(join(shots, day[n].file)) && existsSync(join(shots, j.night[n].file));
const W = day['tabs-0'].rects.w, H = day['tabs-0'].rects.h;
const pc = (r, ax = 0, ay = 0) => r && ({ x: +(r.x / W * 100).toFixed(2), y: +(r.y / H * 100).toFixed(2), w: +(r.w / W * 100).toFixed(2), h: +(r.h / H * 100).toFixed(2) });

for (const t of ['day', 'night']) {
  for (const n of Object.keys(j[t])) {
    await sharp(join(shots, j[t][n].file)).resize(1280).webp({ quality: 68 }).toFile(join(out, `${t}-${n}.webp`));
  }
}

const rows = (n, names, to) => (day[n].rects.tabs || []).map((t, i) => to[i] && t.r && ({ label: `Open ${names[i]}`, ...pc(t.r), to: to[i] })).filter(Boolean);
const names = ['Field notes', 'Reading list', 'Trail map', 'New tab'];
const steps = {};

const tabs = {};
for (const i of [0, 1, 2]) {
  const n = `tabs-${i}`;
  const hot = rows(n, names, ['tabs-0', 'tabs-1', 'tabs-2']);
  if (day[n].rects.newTab) hot.push({ label: 'New tab', ...pc(day[n].rects.newTab), to: 'tabs-new' });
  if (i === 1) { const x = day[n].rects.tabs.find((t) => t.sel)?.x; if (x) hot.push({ label: 'Close Reading list', ...pc(x), to: 'tabs-closed' }); }
  tabs[n] = { hot };
}
tabs['tabs-closed'] = { hot: rows('tabs-closed', ['Field notes', 'Trail map'], ['tabs-0', 'tabs-2']) };
tabs['tabs-new'] = { hot: rows('tabs-new', names, ['tabs-0', 'tabs-1', 'tabs-2']) };
steps.tabs = { start: 'tabs-0', alt: 'The Hune window: a vertical tab list beside the page. Click a tab to open it.', states: tabs };

const spaces = {};
for (const i of [0, 1, 2]) {
  const n = `space-${i}`;
  if (!has(n)) continue;
  spaces[n] = { hot: (day[n].rects.dots || []).map((r, k) => r && ({ label: ['Personal', 'Work', 'Studies'][k] + ' space', ...pc(r), to: `space-${k}` })).filter(Boolean) };
}
steps.spaces = { start: 'space-0', alt: 'The Hune window in the Personal space. Click a dot at the bottom of the tab list to change space.', states: spaces };

const corner = { x: 0, y: 0, w: 3.2, h: 5 };
const tog = pc(day['side-full'].rects.toggle) || { x: 0.6, y: 0.7, w: 2.6, h: 3.4 };
steps.compact = {
  start: 'side-full', alt: 'The Hune window. Use the buttons to fold the tab list to icons or hide it.',
  controlsLabel: 'Sidebar view',
  controls: [{ label: 'Full', to: 'side-full' }, { label: 'Icons only', to: 'side-icons' }, { label: 'Compact', to: 'side-compact' }],
  states: {
    'side-full': { hot: [{ label: 'Fold the tab list to icons', ...tog, to: 'side-icons' }] },
    'side-icons': { hot: [{ label: 'Hide the tab list', ...tog, to: 'side-compact' }] },
    'side-compact': { hot: [{ label: 'Show the tab list', ...corner, to: 'side-full' }] },
  },
};
const SW = { dusk: 'Orange', rose: 'Rose', sage: 'Sage', sky: 'Blue', violet: 'Violet' };
const edit = {};
for (const c of Object.keys(SW)) {
  const n = `edit-${c}`;
  if (!has(n)) continue;
  edit[n] = { hot: Object.entries(SW).map(([k, label]) => day[n].rects.colours?.[k] && ({ label: `${label} colour`, ...pc(day[n].rects.colours[k]), to: `edit-${k}` })).filter(Boolean) };
}
steps.colour = { start: 'edit-dusk', alt: 'The Hune space card, with the colour palette. Click a colour to see the window take it.', states: edit };
for (const s of Object.values(steps)) for (const n of Object.keys(s.states)) if (!has(n)) delete s.states[n];
writeFileSync(new URL('../content/matrix.json', import.meta.url), JSON.stringify({ w: W, h: H, steps }, null, 1));
console.log('states', Object.values(steps).map((s) => Object.keys(s.states).length));
