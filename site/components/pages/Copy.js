'use client';

import { useState } from 'react';
import { Icon } from './Icon';

// One line of code and a button that copies it
export function CopyLine({ code }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setDone(true); setTimeout(() => setDone(false), 1600); } catch {}
  };
  return (
    <div className="p-code">
      <code>{code}</code>
      <button type="button" onClick={copy} aria-label="Copy the command" data-done={done || undefined}><Icon name={done ? 'check' : 'copy'} /></button>
      <span className="sr-only" role="status">{done ? 'Copied' : ''}</span>
    </div>
  );
}
