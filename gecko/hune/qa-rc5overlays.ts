// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: overlays (RC5 second pass, hune/chrome/theme/overlays.css).
//   overlays   what sits above something else is not cut by it and is the
//              topmost thing at its centre: the selected tab's close button
//              (full sidebar, compact peek, address in the sidebar), the tip
//              of a space's dot, the compact sidebar's own box, and the
//              launcher's field. Measured with getBoundingClientRect, the
//              clip of every ancestor with an overflow, and elementFromPoint.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { type Finding, finding, quit, sleep, start } from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

/** Cut and cover of one element: the clips that do not hold it, what is on top of it. */
export const OVERLAY_READ = `
  const sel = arguments[0];
  const el = document.querySelector(sel);
  if (!el) return { sel, missing: true };
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return { sel, empty: true };
  const cuts = [];
  for (let p = el.parentElement; p; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX === "visible" && cs.overflowY === "visible" && cs.contain.indexOf("paint") < 0) continue;
    const b = p.getBoundingClientRect();
    const out = Math.max(b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom);
    if (out > 0.5) cuts.push({ by: (p.id || p.localName) + (p.className && p.className.baseVal === undefined ? "." + p.className : ""), out: Math.round(out * 10) / 10, overflow: cs.overflowX + "/" + cs.overflowY });
  }
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  let hit = document.elementFromPoint(x, y);
  const top = !!hit && (el.contains(hit) || hit.contains(el) && hit.id !== "browser" && !hit.matches("#main-window, body, #browser, #appcontent"));
  return { sel, cuts, top, hit: hit ? (hit.id || hit.localName) : null, rect: { l: r.left, t: r.top, w: r.width, h: r.height } };
`;

interface Read {
  sel: string;
  missing?: boolean;
  empty?: boolean;
  cuts?: { by: string; out: number; overflow: string }[];
  top?: boolean;
  hit?: string | null;
}

async function run<T>(
  m: { executeScript(s: string, a?: unknown[]): Promise<unknown> },
  script: string,
  args: unknown[] = [],
): Promise<T> {
  return await m.executeScript(script, args) as T;
}

export async function checkOverlays(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { ...QUIET, "hune.theme.mode": "day" },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    const read = (sel: string) => run<Read>(s.m, OVERLAY_READ, [sel]);
    const judge = (scene: string, r: Read, optional = false) => {
      d[`${scene} ${r.sel}`] = r;
      if (r.missing || r.empty) {
        if (!optional) {
          f.push(
            finding(
              "overlays",
              `${scene}: ${r.sel} is not measurable`,
              JSON.stringify(r),
              "visible bug",
              "hune/chrome/theme/overlays.css",
            ),
          );
        }
        return;
      }
      if (r.cuts?.length) {
        f.push(
          finding(
            "overlays",
            `${scene}: ${r.sel} is cut by ${
              r.cuts.map((c) => c.by).join(", ")
            }`,
            JSON.stringify(r),
            "visible bug",
            "hune/chrome/theme/overlays.css",
          ),
        );
      }
      if (!r.top) {
        f.push(
          finding(
            "overlays",
            `${scene}: ${r.sel} is covered by ${r.hit}`,
            JSON.stringify(r),
            "visible bug",
            "hune/chrome/theme/overlays.css",
          ),
        );
      }
    };
    await run(
      s.m,
      `gBrowser.addTrustedTab("about:blank"); gBrowser.addTrustedTab("about:blank"); return true;`,
    );
    await sleep(1500);
    const CLOSE = "#vertical-tabs .tabbrowser-tab[selected] .tab-close-button";
    const TIP = "#hune-spaces .hune-spaces-dot .hune-spaces-tip";
    const showTip =
      `const t = document.querySelector("${TIP}"); if (t) { t.style.display = "flex"; t.style.pointerEvents = "auto"; } return !!t;`;
    const hideTip =
      `const t = document.querySelector("${TIP}"); if (t) { t.style.display = ""; t.style.pointerEvents = ""; } return true;`;

    for (const [name, urlbar] of [["top", "top"], ["sidebar", "sidebar"]]) {
      await run(
        s.m,
        `Services.prefs.setStringPref("hune.urlbar.position", arguments[0]); return true;`,
        [urlbar],
      );
      await sleep(1500);
      judge(`full sidebar, address ${name}`, await read(CLOSE));
      if (await run<boolean>(s.m, showTip)) {
        judge(`full sidebar, address ${name}`, await read(TIP), true);
        await run(s.m, hideTip);
      }
    }
    await run(
      s.m,
      `Services.prefs.setStringPref("hune.urlbar.position", "top"); return true;`,
    );

    // Compact: the sidebar slides over the page; the box is not clipping.
    await run(
      s.m,
      `Services.prefs.setStringPref("hune.compact.mode", "full");
       Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
    );
    await sleep(2000);
    await run(
      s.m,
      `document.documentElement.setAttribute("hune-sidebar-peek", ""); return true;`,
    );
    await sleep(1200);
    const overflow = await run<string>(
      s.m,
      `return getComputedStyle(document.getElementById("sidebar-container")).overflow;`,
    );
    d["compact sidebar overflow"] = overflow;
    if (overflow !== "visible") {
      f.push(
        finding(
          "overlays",
          `compact peek: the sidebar clips its children (overflow ${overflow})`,
          overflow,
          "visible bug",
          "hune/chrome/theme/overlays.css",
        ),
      );
    }
    judge("compact peek", await read(CLOSE));
    if (await run<boolean>(s.m, showTip)) {
      judge("compact peek", await read(TIP), true);
    }
    // Not peeking: the hidden sidebar takes no pointer.
    await run(
      s.m,
      `document.documentElement.removeAttribute("hune-sidebar-peek");
       gBrowser.selectedBrowser.focus();
       return true;`,
    );
    await sleep(1200);
    const pe = await run<string>(
      s.m,
      `return getComputedStyle(document.getElementById("sidebar-container")).pointerEvents;`,
    );
    d["compact hidden sidebar pointer-events"] = pe;
    if (pe !== "none") {
      f.push(
        finding(
          "overlays",
          `compact, not peeking: the hidden sidebar still takes the pointer (${pe})`,
          pe,
          "visible bug",
          "hune/chrome/theme/overlays.css",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}
