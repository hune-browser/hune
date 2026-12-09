import { Red_Hat_Display, JetBrains_Mono } from 'next/font/google';
import { siteUrl, siteName, shortLine, description } from '../content/site';
import './tokens.css';
import './globals.css';

// Self-hosted by next/font: latin subset, font-display swap, preloaded. Red Hat Display is variable (all weights in one file).
const sans = Red_Hat_Display({ subsets: ['latin'], variable: '--nf-sans', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--nf-mono', display: 'swap' });

export const metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${siteName}, ${shortLine.toLowerCase().replace(/ browser\.$/, '')} open-source browser built on Gecko`, template: `%s | ${siteName}` },
  description,
  applicationName: siteName,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName, title: `${siteName}, ${shortLine.toLowerCase().replace(/ browser\.$/, '')} open-source browser built on Gecko`, description, url: '/', locale: 'en' },
  twitter: { card: 'summary_large_image', title: `${siteName}, ${shortLine.toLowerCase().replace(/ browser\.$/, '')} open-source browser built on Gecko`, description },
};

export const viewport = {
  themeColor: '#FBF6EE',
};

// Day by default; a choice made with the toggle is kept across pages and visits (set before first paint, so no flash).
// While html.anim-pending is set (no JS, reduced motion, or any page but the home page: never; only the home page runs Motion.js), sections.css holds the start states of the scroll animations
// until Motion.js has set them itself, so the final content never flashes. If that never happens (a script failed), it
// goes 2.5 s after the page has loaded, not after a fixed time, so a slow download never shows the end state early.
// Every load starts at the top so the hero intro is always seen: no scroll restoration on reload.
// Leaving the page (a reload, a link to another site) fades it out: the browser keeps showing the old page until the
// new one paints, and the new one starts with its hero hidden, so without the fade the finished page would vanish
// at once before the intro. On the home page, where the next load plays the intro, it goes at once instead: a fast
// reload would otherwise replace it halfway through the fade, the end state still showing.
// It comes back on its own if no page replaces it (a download, a mail link, the back cache).
// The hero stays hidden while data-intro="wait" (globals.css) and Hero.js takes over; if its script has not run
// within 12 s (failed or very slow), the hero simply shows, still, and Hero.js then skips the intro.
const theme = `var r = document.documentElement, t; try { t = localStorage.getItem('hune-theme'); } catch (e) {}
r.dataset.theme = t === 'night' ? 'night' : 'day';
r.classList.add('js');
var intro = location.pathname === '/' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (intro) { r.classList.add('anim-pending'); addEventListener('load', function () { setTimeout(function () { r.classList.remove('anim-pending'); }, 2500); }); }
r.dataset.intro = 'wait';
setTimeout(function () { if (r.dataset.intro === 'wait') r.dataset.intro = 'off'; }, 12000);
if (!location.hash) { history.scrollRestoration = 'manual'; scrollTo(0, 0); }
var back = function () { delete r.dataset.leave; };
addEventListener('beforeunload', function () { r.dataset.leave = intro ? 'now' : ''; setTimeout(back, 3000); });
addEventListener('pageshow', function (e) { if (e.persisted) back(); });`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
