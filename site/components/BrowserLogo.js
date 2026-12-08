import { Logo } from './Logo';
import { logos } from '../content/logos';

// The logo of a browser, drawn in the text colour. Hune uses its own mark; Edge and DuckDuckGo, which simple-icons does not ship, a plain letter.
export function BrowserLogo({ id, className = 'c-logo' }) {
  if (id === 'hune') return <Logo className={className} />;
  if (id === 'edge' || id === 'duckduckgo') {
    const letter = id === 'edge' ? 'E' : 'D';
    return (
      <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <text x="12" y="16.6" textAnchor="middle" fontSize="13" fontWeight="500" fill="currentColor" fontFamily="var(--font-sans)">{letter}</text>
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={logos[id]} fill="currentColor" />
    </svg>
  );
}
