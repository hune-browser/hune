import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ImageResponse } from 'next/og';
import { siteName } from '../content/site';

// The share card: the same dune by day on the left, melting into night with stars on the right, the mark and the wordmark in the day sky.
// Rendered once at build time.
export const dynamic = 'force-static';
export const alt = 'Hune, a calm, private browser';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const root = process.cwd();
const font = (w) => fs.readFile(path.join(root, `node_modules/@fontsource/red-hat-display/files/red-hat-display-latin-${w}-normal.woff`));
const hero = (n) => sharp(path.join(root, `public/hero/${n}.webp`)).resize(1200, 630, { fit: 'cover', position: 'bottom' }).png().toBuffer();

export default async function Image() {
  const [day, night, regular, medium, logo] = await Promise.all([
    hero('day'), hero('night'), font(400), font(500),
    fs.readFile(path.join(root, '../.da/logo.svg'), 'utf8'), // the two mirrored strokes of the mark
  ]);
  const strokes = [...logo.matchAll(/<path d="([^"]+)"/g)].map((m) => `<path d="${m[1]}"/>`).join('');
  const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 408 372" fill="#2B2118">${strokes}</svg>`;

  // Day to night along x, with the blend centred on the dune's crest.
  const ramp = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset=".6" stop-color="#fff"/><stop offset=".9" stop-color="#000"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/></svg>`,
  );
  const mask = await sharp(ramp).removeAlpha().extractChannel(0).raw().toBuffer();
  const rgb = await sharp(day).removeAlpha().raw().toBuffer();
  const rgba = Buffer.alloc(1200 * 630 * 4);
  for (let i = 0; i < mask.length; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = mask[i]; }
  const dayFaded = await sharp(rgba, { raw: { width: 1200, height: 630, channels: 4 } }).png().toBuffer();
  const blended = await sharp(night).composite([{ input: dayFaded }]).png().toBuffer();

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'Red Hat Display', color: '#2B2118' }}>
        <img src={`data:image/png;base64,${blended.toString('base64')}`} width={1200} height={630} style={{ position: 'absolute', inset: 0 }} alt="" />
        <div style={{ position: 'absolute', left: 84, top: 96, display: 'flex', alignItems: 'center', gap: 34 }}>
          <img src={`data:image/svg+xml;base64,${Buffer.from(markSvg).toString('base64')}`} width={176} height={160} alt="" />
          <div style={{ fontSize: 196, fontWeight: 500, letterSpacing: '-0.05em', lineHeight: 1 }}>{siteName}</div>
        </div>
        <div style={{ position: 'absolute', left: 88, top: 330, display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ fontSize: 54, fontWeight: 500, letterSpacing: '-0.02em' }}>A calm, private browser.</div>
          <div style={{ display: 'flex', alignSelf: 'flex-start', fontSize: 28, fontWeight: 400, color: '#3A2C20', padding: '8px 22px', borderRadius: 999, border: '2px solid rgba(43,33,24,.4)' }}>
            Open source · Pre-alpha
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Red Hat Display', data: regular, weight: 400 }, { name: 'Red Hat Display', data: medium, weight: 500 }] },
  );
}
