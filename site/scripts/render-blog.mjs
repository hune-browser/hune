// The blog's share cards: each post's header drawing (components/blogArt.js, day colours) rendered to
// public/blog/<slug>-og.png, 1200 x 630, with a headless browser (Playwright's Chromium, no window), then compressed
// to a palette PNG with sharp.
// The page itself draws the same SVG inline, so nothing else needs rendering.
//
// Usage, from site/:  node scripts/render-blog.mjs
// Needs Playwright's Chromium once: npx playwright install chromium
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { headerSvg } from '../components/blogArt.js';
import { localePosts } from '../content/blog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'public/blog');
mkdirSync(OUT, { recursive: true });

const font = (pkg, file) => readFileSync(path.join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
const css = `
@font-face { font-family: 'JetBrains Mono'; font-weight: 500; src: url(data:font/woff2;base64,${font('jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff2')}) format('woff2'); }
html, body { margin: 0; } svg { display: block; }`;

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: 'light' });
const page = await ctx.newPage();
for (const p of localePosts()) {
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${headerSvg(p.motif, 'day')}`);
  // The covers' only text is in JetBrains Mono (the calendar's date): load it before the shot, whether or not this cover uses it
  const missing = await page.evaluate(async () => (await document.fonts.load("500 20px 'JetBrains Mono'")).length ? [] : ['JetBrains Mono']);
  const file = path.join(OUT, `${p.slug}-og.png`);
  // A 256-colour palette, dithered: the grain and the gradients stay, the file is about a third of the size
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 1200, height: 630 } });
  writeFileSync(file, await sharp(shot).png({ compressionLevel: 9, palette: true, quality: 95, dither: 1 }).toBuffer());
  console.log(missing.length ? '!! fonts missing:' : 'ok', missing.join(', '), path.relative(root, file));
  if (missing.length) process.exitCode = 1;
}
await browser.close();
