'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger, DrawSVGPlugin, SplitText);

// Scroll motion for the blog, on the same GSAP and Lenis setup as the home page (SmoothScroll.js): scroll-linked
// tweens use scrub: true, so Lenis stays the only smoothing layer. Nothing moves with reduced motion, and the page
// is complete without JavaScript: start states are set here, never in CSS, and only for what is still below the fold.
export function BlogMotion({ children, className }) {
  const root = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const below = (el) => el.getBoundingClientRect().top > innerHeight * 0.92;

        // Hero and cards: the dunes, the sun and the clouds drift at their own depth as the scene scrolls away
        // (a hero from the top of the page; an illustration in the article while it crosses the screen)
        gsap.utils.toArray('.b-scene, .b-art-frame').forEach((scene) => {
          const hero = scene.classList.contains('b-scene');
          scene.querySelectorAll('[data-depth]').forEach((layer) => {
            const d = Number(layer.dataset.depth);
            gsap.fromTo(layer, { y: hero ? 0 : -d * 50 }, {
              y: hero ? d * 90 : d * 50, ease: 'none',
              scrollTrigger: { trigger: scene, start: hero ? 'top top' : 'top bottom', end: 'bottom top', scrub: true },
            });
          });
        });

        // (The hero's own entrance is CSS, blog.css: it plays before this script has loaded, without a flash.)

        // Lines in the article draw themselves as they cross the screen
        gsap.utils.toArray('.b-article [data-draw]').forEach((path) => {
          const box = path.closest('figure, blockquote, aside, li') ?? path;
          gsap.fromTo(path, { drawSVG: '0%' }, {
            drawSVG: '100%', ease: 'none',
            scrollTrigger: { trigger: box, start: 'top 88%', end: 'top 40%', scrub: true },
          });
        });

        // Blocks rise in once, the first time they come on screen
        gsap.utils.toArray('.b-article [data-rise]').filter(below).forEach((el) => {
          gsap.from(el, { y: 28, opacity: 0, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } });
        });

        // Pull quotes light up word by word, like the manifesto on the home page
        gsap.utils.toArray('.b-quote [data-words]').forEach((q) => {
          const words = SplitText.create(q, { type: 'words', wordsClass: 'b-word', aria: 'none' }).words;
          gsap.fromTo(words, { '--a': 0.16 }, {
            '--a': 1, stagger: 0.1, ease: 'none',
            scrollTrigger: { trigger: q, start: 'top 82%', end: 'bottom 52%', scrub: true },
          });
        });

        // The timeline's rail fills as it scrolls; memory bars grow from zero
        gsap.utils.toArray('.b-timeline ol').forEach((ol) => {
          gsap.fromTo(ol, { '--fill': 0 }, { '--fill': 1, ease: 'none', scrollTrigger: { trigger: ol, start: 'top 80%', end: 'bottom 55%', scrub: true } });
        });
        gsap.utils.toArray('.b-article [data-bar]').filter(below).forEach((bar) => {
          gsap.from(bar, { scaleX: 0, transformOrigin: 'left center', duration: 1.2, ease: 'power3.out', scrollTrigger: { trigger: bar, start: 'top 92%', once: true } });
        });
      });
    },
    { scope: root },
  );

  return <main ref={root} className={className}>{children}</main>;
}
