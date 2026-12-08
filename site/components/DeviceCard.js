'use client';

import { useEffect, useState } from 'react';

// Reads a few values the visitor's own browser exposes. Nothing is sent anywhere: no network call, nothing stored.
function family(ua) {
  if (/Firefox\//.test(ua)) return 'Firefox (Gecko)';
  if (/Edg\//.test(ua)) return 'Edge (Chromium)';
  if (/OPR\//.test(ua)) return 'Opera (Chromium)';
  if (/Chrome\//.test(ua)) return 'Chrome or another Chromium browser';
  if (/Safari\//.test(ua)) return 'Safari (WebKit)';
  return 'Unknown';
}

const empty = [['Logical processors'], ['Device memory'], ['JavaScript heap in use'], ['Browser family']];

export function DeviceCard() {
  const [info, setInfo] = useState(null);

  useEffect(() => {
    const mem = performance.memory;
    setInfo({
      cores: navigator.hardwareConcurrency,
      ram: navigator.deviceMemory,
      heap: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
      heapLimit: mem ? Math.round(mem.jsHeapSizeLimit / 1048576) : null,
      family: family(navigator.userAgent),
    });
  }, []);

  const rows = info
    ? [
        ['Logical processors', info.cores ? String(info.cores) : 'Not exposed'],
        ['Device memory', info.ram ? `${info.ram} GB or more (rounded by the browser)` : 'Not exposed by this browser'],
        ['JavaScript heap in use', info.heap != null ? `${info.heap} MB of a ${info.heapLimit} MB limit` : 'Not exposed by this browser'],
        ['Browser family', info.family],
      ]
    : empty;

  return (
    <aside className="c-device" aria-labelledby="c-device-title">
      <h3 id="c-device-title">Your device</h3>
      <p className="c-device-lede">
        What your own browser reports, read in this page. Nothing leaves it: no request is made and nothing is stored.
        Browsers round or hide some of these values on purpose, and these are not Hune’s figures.
      </p>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v ?? '…'}</dd></div>
        ))}
      </dl>
    </aside>
  );
}
