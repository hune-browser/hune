import { repo } from '../components/links';

// Public URL of the site, used for canonical links, Open Graph, the sitemap and robots.txt.
// SITE_URL overrides it, for a preview deploy.
export const siteUrl = process.env.SITE_URL || 'https://hunebrowser.app';

export const siteName = 'Hune';
export const tagline = 'A browser as light as the wind.';
// Plain line for titles, descriptions and the preview image: nothing in it claims a measurement.
export const shortLine = 'A calm, private browser.';
export const description =
  'Hune is an open-source desktop browser on Gecko, the engine behind Firefox, with an interface of its own. Private by default. Version 1, built in the open.';

// The download call to action, rendered by components/Download.js wherever it appears (nav, hero, end of the page).
// One flag switches all of them:
//   'early'     a Download button, like 'live', that points at the repository until v1 ships; the end of the page says the build is coming
//   'live'      a Download button to the latest release
//   'waitlist'  a sign-up button to `waitlist.href`
//   'disabled'  the button stays visible but greyed out, with `disabled.label`
export const download = {
    state: 'live',
  early: { label: 'Download', href: repo },
  live: { label: 'Download', href: '/download' },
  waitlist: { label: 'Join the waitlist', href: null },
  disabled: { label: 'Not available yet' },
};

// Who makes it
export const maker = { name: 'Flukx Studio', href: 'https://flukxstudio.fr' };

// What the released Hune is built on (gecko/floorp-runtime.lock.json, hune/upstream.json). Releases reach the site by
// themselves (releases.json), this does not: until it is changed, the pages leave the engine out for a newer version.
export const builtOn = { hune: '1.0.4', firefox: '162.0.1', floorp: '12.21.6' };
export const onFirefox = (version) => (version === builtOn.hune ? `, on Firefox ${builtOn.firefox}` : '');
