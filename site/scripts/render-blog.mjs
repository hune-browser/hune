// The blog's share cards: each post's header drawing (components/blogArt.js, day colours) rendered to
// public/blog/<slug>-og.png, 1200 x 630, with a headless browser (Playwright's Chromium, no window).
// The page itself draws the same SVG inline, so nothing else needs rendering.
//
// Usage, from site/:  node scripts/render-blog.mjs
// Needs Playwright's Chromium once: npx playwright install chromium
import path from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { headerSvg } from '../components/blogArt.js';
import { localePosts } from '../content/blog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'public/blog');
mkdirSync(OUT, { recursive: true });

const font = (pkg, file) => readFileSync(path.join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
const css = `
@font-face { font-family: 'Red Hat Display'; font-weight: 500; src: url(data:font/woff2;base64,${font('red-hat-display', 'red-hat-display-latin-500-normal.woff2')}) format('woff2'); }
@font-face { font-family: 'JetBrains Mono'; font-weight: 500; src: url(data:font/woff2;base64,${font('jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff2')}) format('woff2'); }
html, body { margin: 0; } svg { display: block; }`;

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: 'light' });
const page = await ctx.newPage();
for (const p of localePosts()) {
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${headerSvg(p.motif, p.tag, 'day')}`);
  await page.evaluate(() => document.fonts.ready);
  const missing = await page.evaluate(() => ['Red Hat Display', 'JetBrains Mono'].filter((f) => !document.fonts.check(`500 20px '${f}'`)));
  const file = path.join(OUT, `${p.slug}-og.png`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(missing.length ? '!! fonts missing:' : 'ok', missing.join(', '), path.relative(root, file));
  if (missing.length) process.exitCode = 1;
}
await browser.close();
