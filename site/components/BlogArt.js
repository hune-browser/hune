import { useId } from 'react';
import { Logo } from './Logo';

// Original artwork for the blog, drawn with the site's tokens so day and night both work. No third-party asset,
// except the Arc mark (public/brands/arc.svg, from arc.net), shown only to name Arc (THIRD-PARTY-NOTICES.md).
// Motion is added by BlogMotion.js: [data-depth] layers drift with the scroll, [data-draw] paths draw themselves.

// Stars at fixed places (a small seeded generator), shown only at night through --stars
function stars(n, w, h, seed) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => [Math.round(r() * w), Math.round(r() * h), (0.6 + r() * 1.3).toFixed(2)]);
}

// The desert at the bottom of every scene: back, lit and front dunes, plus gusts
function Desert({ id, w = 1200, h = 600, sun = [600, 400], seed = 7 }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="b-s-sky1" />
          <stop offset=".6" className="b-s-sky2" />
          <stop offset="1" className="b-s-sky3" />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" className="b-s-glow" />
          <stop offset="1" className="b-s-glow-0" />
        </radialGradient>
        <linearGradient id={`${id}-back`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="b-s-back1" /><stop offset="1" className="b-s-back2" /></linearGradient>
        <linearGradient id={`${id}-lit`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="b-s-lit1" /><stop offset="1" className="b-s-lit2" /></linearGradient>
        <linearGradient id={`${id}-front`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="b-s-front1" /><stop offset="1" className="b-s-front2" /></linearGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#${id}-sky)`} />
      <g className="b-stars">
        {stars(70, w, h * 0.6, seed).map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}
      </g>
      <g data-depth="0.15">
        <circle cx={sun[0]} cy={sun[1]} r={h * 0.42} fill={`url(#${id}-glow)`} />
        <circle className="b-sun" cx={sun[0]} cy={sun[1]} r={h * 0.1} />
      </g>
      <g data-depth="0.3">
        <ellipse className="b-cloud-1" cx={w * 0.2} cy={h * 0.3} rx={w * 0.16} ry={h * 0.035} />
        <ellipse className="b-cloud-2" cx={w * 0.78} cy={h * 0.22} rx={w * 0.13} ry={h * 0.028} />
      </g>
      <path data-depth="0.35" fill={`url(#${id}-back)`} d={`M0 ${h * 0.7} C ${w * 0.18} ${h * 0.6} ${w * 0.32} ${h * 0.62} ${w * 0.5} ${h * 0.68} S ${w * 0.82} ${h * 0.58} ${w} ${h * 0.64} V${h + 150} H0Z`} />
      <path data-depth="0.5" fill={`url(#${id}-lit)`} d={`M0 ${h * 0.8} C ${w * 0.2} ${h * 0.7} ${w * 0.38} ${h * 0.72} ${w * 0.56} ${h * 0.8} S ${w * 0.86} ${h * 0.74} ${w} ${h * 0.78} V${h + 150} H0Z`} />
      <path data-depth="0.7" fill={`url(#${id}-front)`} d={`M0 ${h * 0.9} C ${w * 0.25} ${h * 0.84} ${w * 0.45} ${h * 0.88} ${w * 0.62} ${h * 0.92} S ${w * 0.9} ${h * 0.86} ${w} ${h * 0.9} V${h + 150} H0Z`} />
      <g className="b-gusts" data-depth="0.2">
        <path data-draw="" d={`M${w * 0.04} ${h * 0.44} C ${w * 0.2} ${h * 0.38} ${w * 0.3} ${h * 0.5} ${w * 0.46} ${h * 0.42}`} />
        <path data-draw="" d={`M${w * 0.58} ${h * 0.5} C ${w * 0.7} ${h * 0.44} ${w * 0.82} ${h * 0.54} ${w * 0.96} ${h * 0.46}`} />
      </g>
    </>
  );
}

// On a card the title names the post, so the marks there are decorative
function ArcMark({ alt }) {
  return <img className="b-mark-img" src="/brands/arc.svg" alt={alt} width="132" height="111" decoding="async" />;
}

// Hero of a post, and the same scene smaller on its card (`card`)
export function BlogHero({ kind, card = false }) {
  const id = useId().replace(/:/g, '');
  const Tag = card ? 'div' : 'figure';
  return (
    <Tag className="b-scene" data-kind={kind} data-card={card ? '' : undefined}>
      <svg className="b-scene-bg" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <Desert id={id} sun={kind === 'arc' ? [600, 430] : [860, 400]} seed={kind === 'arc' ? 11 : 29} />
      </svg>
      {kind === 'arc' && (
        <div className="b-scene-fg">
          <div className="b-pair">
            <div className="b-mark" data-rise-hero="">
              <span className="b-tile b-tile-arc"><ArcMark alt={card ? '' : 'Arc logo'} /></span>
              <span className="b-mark-name">Arc</span>
            </div>
            <svg className="b-link" viewBox="0 0 160 40" aria-hidden="true">
              <path data-draw-hero="" d="M6 26 C 40 6, 70 34, 104 18 S 140 12, 150 20" />
              <path data-draw-hero="" d="M140 12 L151 20 L139 27" />
            </svg>
            <div className="b-mark" data-rise-hero="">
              <span className="b-tile b-tile-hune"><Logo label={card ? undefined : 'Hune logo'} /></span>
              <span className="b-mark-name">Hune</span>
            </div>
          </div>
        </div>
      )}
      {kind === 'v1' && (
        <div className="b-scene-fg">
          <div className="b-v1">
            <span className="b-tile b-tile-hune" data-rise-hero=""><Logo label={card ? undefined : 'Hune logo'} /></span>
            <span className="b-v1-word" data-rise-hero="">v1</span>
          </div>
        </div>
      )}
    </Tag>
  );
}

// Section illustrations
export function BlogArt({ name, caption }) {
  const id = useId().replace(/:/g, '');
  let art = null;

  if (name === 'sunset') {
    art = (
      <svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <Desert id={id} h={520} sun={[880, 320]} seed={5} />
        <g data-depth="0.45" className="b-win">
          <rect x="380" y="120" width="440" height="310" rx="24" className="b-win-frame" />
          <rect x="398" y="138" width="116" height="274" rx="13" className="b-win-side" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x="412" y={156 + i * 32} width={i === 2 ? 88 : 76 - (i % 3) * 9} height="14" rx="7" className={i === 2 ? 'b-win-tab-on' : 'b-win-tab'} />)}
          <rect x="528" y="138" width="274" height="274" rx="15" className="b-win-page" />
          <path data-draw="" className="b-win-ink" d="M556 190 H760 M556 222 H712 M556 254 H736" />
        </g>
        <path data-depth="0.7" className="b-sand" d="M0 430 C 260 400 420 470 640 440 S 980 400 1200 430 V680 H0Z" />
      </svg>
    );
  }

  if (name === 'window') {
    const tabs = [[118, 'Today', true], [160], [196, null, false, true], [232], [268, 'Folder'], [304, null, false, false, true], [340, null, false, false, true], [384, 'Earlier', true], [426]];
    art = (
      <svg viewBox="0 0 1000 560" aria-hidden="true">
        <rect x="8" y="8" width="984" height="544" rx="28" className="b-w-frame" />
        <circle cx="48" cy="44" r="9" className="b-w-dot" /><circle cx="78" cy="44" r="9" className="b-w-dot" />
        <rect x="300" y="30" width="460" height="28" rx="14" className="b-w-field" />
        <path data-draw="" className="b-w-gust" d="M330 66 C 420 58 520 72 620 64" />
        <rect x="30" y="80" width="56" height="26" rx="8" className="b-w-ess" /><rect x="94" y="80" width="56" height="26" rx="8" className="b-w-ess" /><rect x="158" y="80" width="56" height="26" rx="8" className="b-w-ess" />
        {tabs.map(([y, label, heading, on, nested], i) => (
          heading
            ? <text key={i} x="34" y={y + 14} className="b-w-head">{label}</text>
            : label
              ? <g key={i}><path className="b-w-folder" d={`M32 ${y + 4} h14 l4 4 h16 v14 h-34z`} /><rect x="76" y={y + 8} width="110" height="10" rx="5" className="b-w-line" /></g>
              : <g key={i}><rect x={nested ? 44 : 28} y={y} width={nested ? 182 : 198} height="28" rx="9" className={on ? 'b-w-tab-on' : 'b-w-tab'} /><circle cx={(nested ? 44 : 28) + 16} cy={y + 14} r="6" className="b-w-fav" /><rect x={(nested ? 44 : 28) + 30} y={y + 10} width={nested ? 100 : 120 - (i % 3) * 18} height="8" rx="4" className="b-w-line" /></g>
        ))}
        <rect x="58" y="496" width="138" height="30" rx="15" className="b-w-pill" />
        <circle cx="92" cy="511" r="5" className="b-w-pill-dot" /><circle cx="114" cy="511" r="5" className="b-w-pill-dot-off" /><circle cx="136" cy="511" r="5" className="b-w-pill-dot-off" />
        <defs>
          <clipPath id={`${id}-page`}><rect x="246" y="80" width="726" height="452" rx="20" /></clipPath>
        </defs>
        <g clipPath={`url(#${id}-page)`}>
          <rect x="246" y="80" width="726" height="452" className="b-w-page" />
          <path className="b-w-dune-1" d="M246 420 C 420 370 560 400 700 430 S 900 390 972 410 V532 H246Z" />
          <path className="b-w-dune-2" d="M246 470 C 400 440 600 470 760 480 S 920 460 972 470 V532 H246Z" />
          <rect x="300" y="140" width="300" height="22" rx="11" className="b-w-text" />
          <rect x="300" y="178" width="420" height="12" rx="6" className="b-w-text-2" />
          <rect x="300" y="200" width="360" height="12" rx="6" className="b-w-text-2" />
        </g>
        {[[232, 93], [232, 282], [218, 511], [930, 120]].map(([x, y], i) => (
          <g key={i} className="b-w-call"><circle cx={x} cy={y} r="17" /><text x={x} y={y + 6} textAnchor="middle">{i + 1}</text></g>
        ))}
      </svg>
    );
    return (
      <figure className="b-art b-art-ui" data-rise="">
        {art}
        <ol className="b-legend">
          <li>Essentials, in every space</li>
          <li>A folder of tabs</li>
          <li>The space switcher</li>
          <li>The page, as an inset card</li>
        </ol>
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    );
  }

  if (name === 'carry') {
    const rows = [
      ['Bookmarks', 'In v1', 'on'],
      ['Passwords, from a CSV export', 'In v1', 'on'],
      ['History', 'v1.1', 'soon'],
      ['Arc’s sidebar: spaces, pinned tabs, folders', 'After v1, issue #80', 'later'],
    ];
    return (
      <figure className="b-art b-carry" data-rise="">
        <div className="b-carry-head" aria-hidden="true"><span>From a Chromium browser</span><span>Into Hune</span></div>
        <ul>
          {rows.map(([what, when, state]) => (
            <li key={what} data-state={state}>
              <span className="b-carry-what">{what}</span>
              <svg className="b-carry-line" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true"><path data-draw={state === 'on' ? '' : undefined} d="M2 10 C 50 2, 90 18, 140 10 S 190 6, 198 10" /></svg>
              <span className="b-carry-when">{when}</span>
            </li>
          ))}
        </ul>
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    );
  }

  if (name === 'shield') {
    const dots = Array.from({ length: 9 }, (_, i) => i);
    art = (
      <svg viewBox="0 0 1000 420" aria-hidden="true">
        <rect width="1000" height="420" rx="28" className="b-sh-bg" />
        {dots.map((i) => {
          const y = 60 + i * 36;
          return (
            <g key={i}>
              <path data-draw="" className="b-sh-wind" d={`M40 ${y} C 200 ${y - 18} 330 ${y + 18} 470 ${y}`} />
              <circle className="b-sh-dot" cx={470 - (i % 3) * 30} cy={y} r="5" />
            </g>
          );
        })}
        <path className="b-sh-wall" data-draw="" d="M520 40 C 500 140 500 280 520 380" />
        <rect x="580" y="70" width="360" height="280" rx="22" className="b-sh-page" />
        <rect x="620" y="114" width="200" height="18" rx="9" className="b-sh-text" />
        <rect x="620" y="150" width="270" height="10" rx="5" className="b-sh-text-2" />
        <rect x="620" y="170" width="240" height="10" rx="5" className="b-sh-text-2" />
        <rect x="620" y="190" width="256" height="10" rx="5" className="b-sh-text-2" />
        <path className="b-sh-check" data-draw="" d="M850 290 l18 18 l36 -42" />
      </svg>
    );
  }

  if (name === 'signed') {
    const steps = [
      ['Release files', 'The installer, the zip, every file of the package'],
      ['hune-release.json', 'Each file with its size and SHA-256'],
      ['Ed25519 signature', 'Over the whole manifest'],
      ['Hune checks', 'Signature and files, before anything is shown or installed'],
    ];
    return (
      <figure className="b-art b-flow" data-rise="">
        <ol>
          {steps.map(([h, t], i) => (
            <li key={h}>
              <span className="b-flow-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <strong>{h}</strong>
              <span>{t}</span>
            </li>
          ))}
        </ol>
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    );
  }

  if (!art) return null;
  return (
    <figure className="b-art" data-name={name} data-rise="">
      <div className="b-art-frame">{art}</div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
