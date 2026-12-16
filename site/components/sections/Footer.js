import { Logo } from '../Logo';
import { footerLinks, linkedin, repo } from '../links';
import { maker } from '../../content/site';

export function Footer({ home = true }) {
  return (
    <footer className="m-footer">
      <div className="m-wrap m-footer-row">
        <a className="brand" href={home ? '#top' : '/'} aria-label={home ? 'Hune, back to top' : 'Hune, home'}>
          <Logo />
          <span>Hune</span>
        </a>
        <nav className="m-footer-links" aria-label="Footer">
          {footerLinks(home).map(([label, href]) => <a key={label} href={href}>{label}</a>)}
          <a className="m-footer-social" href={repo} aria-label="Hune on GitHub" rel="noopener">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56v-2.17c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.9-.38 2.88-.39.98 0 1.96.13 2.88.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12v3.14c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>
          </a>
          <a className="m-footer-social" href={linkedin} aria-label="Hune on LinkedIn" rel="noopener">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>
          </a>
        </nav>
      </div>
      <div className="m-wrap m-footer-row m-footer-meta">
        <p>Hune by <a href={maker.href}>{maker.name}</a>. Built in the open.</p>
        <p>Hune (/yn/), the top of the mast. <a href="mailto:hello@hunebrowser.app">hello@hunebrowser.app</a></p>
      </div>
    </footer>
  );
}
