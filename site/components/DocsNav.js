'use client';

import { useEffect, useState } from 'react';

// Table of contents by theme, with the section nearest the top of the window marked. On a narrow screen it is one block to open.
export function DocsNav({ groups }) {
  const [active, setActive] = useState(groups[0][1][0][0]);

  useEffect(() => {
    const els = groups.flatMap(([, items]) => items).map(([id]) => document.getElementById(id)).filter(Boolean);
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting);
        if (seen.length) setActive(seen[0].target.id);
      },
      { rootMargin: '-15% 0px -75% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [groups]);

  const list = groups.map(([group, items]) => (
    <div key={group}>
      <p>{group}</p>
      <ul>
        {items.map(([id, name]) => <li key={id}><a href={`#${id}`} aria-current={active === id ? 'true' : undefined}>{name}</a></li>)}
      </ul>
    </div>
  ));
  return (
    <nav className="d-nav" aria-label="On this page">
      <div className="d-nav-wide">{list}</div>
      <details className="d-nav-small" onClick={(e) => { if (e.target.closest('a')) e.currentTarget.open = false; }}>
        <summary>On this page</summary>
        <div>{list}</div>
      </details>
    </nav>
  );
}
