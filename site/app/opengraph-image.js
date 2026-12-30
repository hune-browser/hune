import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ImageResponse } from 'next/og';
import { siteName, shortLine } from '../content/site';
import { ridge } from '../components/ridge';

// The share card: the day dune of the hero, the mark and the wordmark centred behind its crest (clipped by the same ridge as the hero), the line below.
// Rendered once at build time.
export const dynamic = 'force-static';
export const alt = 'Hune, a calm, private browser';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const root = process.cwd();
const W = 1200, H = 630;
const boxH = W * 941 / 1672; // the hero photo at the card's width
const SHIFT = 95; // the photo is lowered so the lockup sits at the exact centre, fully above the crest
const font = (w) => fs.readFile(path.join(root, `node_modules/@fontsource/red-hat-display/files/red-hat-display-latin-${w}-normal.woff`));
const render = async (node, fonts) => Buffer.from(await new ImageResponse(node, { ...size, fonts }).arrayBuffer());

export default async function Image() {
  const [photo, regular, medium, logo] = await Promise.all([
    sharp(path.join(root, 'public/hero/day.webp')).resize(W, Math.round(boxH)).extend({ top: 200, extendWith: 'copy' }).png().toBuffer()
      .then((b) => sharp(b).extract({ left: 0, top: 200 - (H - Math.round(boxH) + SHIFT), width: W, height: H }).png().toBuffer()),
    font(400), font(500),
    fs.readFile(path.join(root, '../design/brand/logo.svg'), 'utf8'), // the two mirrored strokes of the mark
  ]);
  const fonts = [{ name: 'Red Hat Display', data: regular, weight: 400 }, { name: 'Red Hat Display', data: medium, weight: 500 }];

  const strokes = [...logo.matchAll(/<path d="([^"]+)"/g)].map((m) => `<path d="${m[1]}"/>`).join('');
  const markUri = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 408 372" fill="#2B2118">${strokes}</svg>`).toString('base64')}`;

  const frame = { width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'Red Hat Display', color: '#2B2118' };
  const lockup = await render(
    <div style={frame}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 197, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 36 }}>
        <img src={markUri} width={198} height={180} alt="" />
        <div style={{ fontSize: 240, fontWeight: 500, letterSpacing: '-0.05em', lineHeight: 1 }}>{siteName}</div>
      </div>
    </div>,
    fonts,
  );
  const line = await render(
    <div style={frame}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 488, display: 'flex', justifyContent: 'center', fontSize: 46, fontWeight: 500, letterSpacing: '-0.02em' }}>{shortLine}</div>
    </div>,
    fonts,
  );

  // The same ridge as the hero (components/ridge.js, in the photo's box units): the lockup shows only in the sky above the dune.
  // The photo is cover-fitted from the bottom, so its box is W by W * 941 / 1672 with the top cropped.
  const sky = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path transform="translate(0 ${H - boxH + SHIFT}) scale(${W} ${boxH})" d="${ridge}" fill="#fff"/></svg>`);
  const behind = await sharp(lockup).composite([{ input: sky, blend: 'dest-in' }]).png().toBuffer();

  const out = await sharp(photo).composite([{ input: behind }, { input: line }]).png().toBuffer();
  return new Response(out, { headers: { 'Content-Type': 'image/png' } });
}
