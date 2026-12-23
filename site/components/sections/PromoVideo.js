import { existsSync } from 'node:fs';
import { join } from 'node:path';

// PROMO VIDEO: its place on the home page. Nothing shows until the file is there. To turn it on, add
//   public/media/promo/hune.mp4    (required; Cloudflare refuses a file over 25 MB)
//   public/media/promo/hune.webp   (the still shown before it plays, 1920 x 1080)
//   public/media/promo/hune.vtt    (captions, if anyone speaks)
// and build again.
const has = (ext) => existsSync(join(process.cwd(), 'public', 'media', 'promo', `hune.${ext}`));

export function PromoVideo() {
  if (!has('mp4')) return null;
  return (
    <section className="m-wrap m-promo" id="film" aria-label="Hune, the film">
      <video controls playsInline preload="none" width="1920" height="1080" poster={has('webp') ? '/media/promo/hune.webp' : undefined}>
        <source src="/media/promo/hune.mp4" type="video/mp4" />
        {has('vtt') && <track kind="captions" src="/media/promo/hune.vtt" srcLang="en" label="English" default />}
      </video>
    </section>
  );
}
