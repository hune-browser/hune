export const repo = 'https://github.com/hune-browser/hune';
export const linkedin = 'https://www.linkedin.com/company/hune-browser';

const all = {
  why: ['Why Hune', '#why'],
  features: ['Features', '#features'],
  roadmap: ['Roadmap', '/roadmap'],
  changelog: ['Changelog', '/changelog'],
  releases: ['Releases', '/releases'],
  docs: ['Docs', '/docs'],
  compare: ['Compare', '/compare'],
  blog: ['Blog', '/blog'],
  download: ['Download', '/download'],
  privacy: ['Privacy', '/privacy'],
  github: ['GitHub', repo],
};

// Section anchors point back to the home page from any other page
const resolve = (keys, home) => keys.map((k) => all[k]).map(([label, href]) => [label, !home && href.startsWith('#') ? `/${href}` : href]);

// The nav keeps the main sections and pages; GitHub is the button next to it, everything is in the footer
export const navLinks = (home = true) => resolve(['why', 'features', 'roadmap', 'changelog'], home);
export const footerLinks = (home = true) => resolve(['why', 'features', 'roadmap', 'changelog', 'releases', 'docs', 'compare', 'blog', 'download', 'privacy'], home);
