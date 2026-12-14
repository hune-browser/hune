import { Logo } from '../Logo';
import { footerLinks, linkedin } from '../links';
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
