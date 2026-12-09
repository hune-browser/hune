// The blog's images: writes each page of marketing/blog/figures.mjs to marketing/blog/<name>.html, then renders it
// with a headless browser (Playwright's Chromium, no window) to public/blog/: the covers and figures as 1920 x 1080 WebP
// (1200 x 675 at 1.6x, sharp on dense screens), the share cards as 1200 x 630 PNG (what every social network reads).
// A guard lists anything that spills out of the frame or out of its card, so a cut word is caught before it ships.
//
// Usage, from site/:
//   node scripts/render-blog.mjs              write the HTML and render everything
//   node scripts/render-blog.mjs arc-is       only the images whose name contains one of the filters
//   node scripts/render-blog.mjs --html       write the HTML only (no browser), to open a page by hand
// Needs Playwright's Chromium once: npx playwright install chromium
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { images, shareCards } from '../marketing/blog/figures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'marketing/blog');
const OUT = path.join(root, 'public/blog');
mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const htmlOnly = args.includes('--html');
const only = args.filter((a) => !a.startsWith('--'));
const jobs = [
  ...Object.entries(images).map(([name, fn]) => ({ name, html: fn(), w: 1200, h: 675, scale: 1.6, type: 'webp' })),
  ...Object.entries(shareCards).map(([name, fn]) => ({ name, html: fn(), w: 1200, h: 630, scale: 1, type: 'png' })),
].filter((j) => !only.length || only.some((f) => j.name.includes(f)));

for (const j of jobs) writeFileSync(path.join(SRC, `${j.name}.html`), j.html);
if (htmlOnly) {
  console.log(`wrote ${jobs.length} pages to marketing/blog/`);
  process.exit(0);
}

const { chromium } = await import('playwright');
const browser = await chromium.launch();
let failed = 0;
for (const j of jobs) {
  const ctx = await browser.newContext({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: j.scale, colorScheme: 'light' });
  const p = await ctx.newPage();
  await p.goto(`file:///${path.join(SRC, `${j.name}.html`).replaceAll('\\', '/')}`);
  await p.waitForLoadState('networkidle');
  await p.evaluate(() => document.fonts.ready);
  const over = await p.evaluate(() => {
    const pg = document.querySelector('.page').getBoundingClientRect();
    const bad = [];
    const what = (el) => `${el.tagName.toLowerCase()}.${el.className?.baseVal ?? el.className} "${(el.textContent || '').trim().slice(0, 30)}"`;
    for (const el of document.querySelectorAll('.page *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || (el.tagName !== 'svg' && el.closest('svg'))) continue;
      if (r.left < pg.left - 0.5 || r.right > pg.right + 0.5 || r.top < pg.top - 0.5 || r.bottom > pg.bottom + 0.5) bad.push(`out of frame: ${what(el)}`);
    }
    for (const el of document.querySelectorAll('.card, .h, .p, .t')) {
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) bad.push(`too big for its box: ${what(el)}`);
    }
    for (const img of document.images) if (!img.complete || !img.naturalWidth) bad.push(`image missing: ${img.getAttribute('src')}`);
    return bad;
  });
  const png = await p.screenshot({ clip: { x: 0, y: 0, width: j.w, height: j.h } });
  const file = path.join(OUT, `${j.name}.${j.type}`);
  const img = sharp(png);
  const info = await (j.type === 'webp' ? img.webp({ quality: 82, effort: 6 }) : img.png({ compressionLevel: 9, palette: false })).toFile(file);
  await ctx.close();
  if (over.length) failed += 1;
  console.log(over.length ? '!!' : 'ok', `${j.name}.${j.type}`, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`, over.join(' | '));
}
await browser.close();
if (failed) process.exitCode = 1;
