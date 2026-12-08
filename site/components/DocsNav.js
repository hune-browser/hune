'use client';

import { useEffect, useState } from 'react';

// Left table of contents with scroll-spy: the section nearest the top of the window is marked.
export function DocsNav({ items }) {
  const [active, setActive] = useState(items[0][0]);

  useEffect(() => {
    const els = items.map(([id]) => document.getElementById(id)).filter(Boolean);
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting);
        if (seen.length) setActive(seen[0].target.id);
      },
      { rootMargin: '-15% 0px -75% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);

  return (
    <nav className="d-nav" aria-label="On this page">
      <p className="d-nav-h">On this page</p>
      <ol>
        {items.map(([id, name]) => (
          <li key={id}>
            <a href={`#${id}`} aria-current={active === id ? 'true' : undefined}>{name}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
