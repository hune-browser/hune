/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Each space's own look (design/refonte/PLAN.md, T12): a plain colour or a
// gradient, frost, a glow and controls in the space's colour. The theme of
// the current space drives CSS variables on the window (--g1, --g2,
// --angle, --sp-ink, --sp-on-ink, --glow, --frost-spread, --frost-opacity;
// theme/space-theme.css) and on Hune's pages open in it. Switching space
// crossfades them within the user's animation duration.
//
// The theme is edited in the space card (hune-spaces/dialog.ts), the only
// editor of a space since RC6 (B4); Settings' "hune-space-theme-open"
// opens that card too.
//
// Each theme and icon is kept in the space's look, through the API of
// hune-spaces (spaces.ts). Private windows keep their own night violet.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { createEffect, createRoot, createSignal, onCleanup } from "solid-js";
import {
  CSS_VARS,
  cssVars,
  resolve,
  TINT_ANGLE_PREF,
  TINT_PREF,
  TINT_VARS,
  tintVars,
} from "./model.ts";
import { currentSpaceId, onSpacesChanged, readThemes } from "./spaces.ts";
import type { Mode } from "./types.ts";

const ATTR = "hune-space-theme";
const FOLLOW_ATTR = "hune-space-follow";
/** Set when the global tint (pref `hune.theme.tint`, set in Settings > Appearance) is on. */
const TINT_ATTR = "hune-tint";

function isPrivate(): boolean {
  try {
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
    ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };
    return PrivateBrowsingUtils.isWindowPrivate(window);
  } catch {
    return false;
  }
}

/** A page of Hune's (system principal, about: or chrome://hune-pages). */
function isHunePage(doc: Document | null | undefined): doc is Document {
  if (!doc?.documentElement) return false;
  try {
    const uri = doc.documentURI;
    return doc.nodePrincipal.isSystemPrincipal &&
      (uri.startsWith("about:") || uri.startsWith("chrome://hune-pages/"));
  } catch {
    return false;
  }
}

type Vars = Record<string, string> | null;

function paintRoot(el: HTMLElement, vars: Vars, follow: boolean): void {
  for (const name of [...CSS_VARS, "--accent", "--on-accent"]) {
    el.style.removeProperty(name);
  }
  if (!vars) {
    el.removeAttribute(FOLLOW_ATTR);
    return;
  }
  for (const [name, value] of Object.entries(vars)) {
    el.style.setProperty(name, value);
  }
  if (follow) el.setAttribute(FOLLOW_ATTR, "true");
  else el.removeAttribute(FOLLOW_ATTR);
}

@noraComponent(import.meta.hot)
export default class HuneSpaceTheme extends NoraComponentBase {
  init(): void {
    const root = document.documentElement as HTMLElement | null;
    if (!root || isPrivate()) return;

    const modeOf = (): Mode =>
      root.getAttribute("hune-theme") === "night" ? "night" : "day";
    const [mode, setMode] = createSignal<Mode>(modeOf());
    const modeObserver = new MutationObserver(() => setMode(modeOf()));
    modeObserver.observe(root, { attributeFilter: ["hune-theme"] });

    const [themes, setThemes] = createSignal(readThemes());
    const stopWatching = onSpacesChanged(() => setThemes(readThemes()));

    const readTint = () => ({
      color: Services.prefs.getStringPref(TINT_PREF, ""),
      angle: Services.prefs.getIntPref(TINT_ANGLE_PREF, 180),
    });
    const [tint, setTint] = createSignal(readTint());
    const tintObserver = { observe: () => setTint(readTint()) };
    for (const p of [TINT_PREF, TINT_ANGLE_PREF]) {
      Services.prefs.addObserver(p, tintObserver);
    }

    /** What the window and the pages show now. */
    let current: { vars: Vars; follow: boolean } = {
      vars: null,
      follow: false,
    };

    const gb = () =>
      (globalThis as unknown as {
        gBrowser?: {
          browsers: Array<
            XULElement & {
              isRemoteBrowser: boolean;
              contentDocument: Document | null;
            }
          >;
        };
      }).gBrowser;

    const paintPage = (doc: Document) => {
      const el = doc.documentElement as HTMLElement;
      const vars = current.vars && current.follow
        ? {
          ...current.vars,
          "--accent": current.vars["--sp-ink"],
          "--on-accent": current.vars["--sp-on-ink"],
        }
        : current.vars;
      paintRoot(el, vars, current.follow);
      el.setAttribute(ATTR, current.vars ? "on" : "none");
    };
    const paintPages = () => {
      for (const b of gb()?.browsers ?? []) {
        try {
          if (!b.isRemoteBrowser && isHunePage(b.contentDocument)) {
            paintPage(b.contentDocument);
          }
        } catch { /* a browser being torn down */ }
      }
    };
    const onPageLoad = (e: Event) => {
      const doc = e.target as Document;
      if (doc === document || !isHunePage(doc)) return;
      const top = (doc.defaultView?.browsingContext as
        | { topChromeWindow?: Window | null }
        | undefined)?.topChromeWindow;
      if (top !== window) return;
      paintPage(doc);
    };
    globalThis.addEventListener("DOMContentLoaded", onPageLoad, true);

    const dispose = createRoot((dispose) => {
      createEffect(() => {
        const id = currentSpaceId();
        const theme = id ? themes()[id] : undefined;
        const m = mode();
        current = theme
          ? { vars: cssVars(resolve(theme, m)), follow: theme.follow }
          : { vars: null, follow: false };
        paintRoot(root, current.vars, current.follow);
        root.setAttribute(ATTR, current.vars ? "on" : "none");
        paintPages();
      });
      createEffect(() => {
        const { color, angle } = tint();
        const vars = tintVars(color, angle, mode());
        for (const name of TINT_VARS) root.style.removeProperty(name);
        for (const [name, value] of Object.entries(vars ?? {})) {
          root.style.setProperty(name, value);
        }
        root.toggleAttribute(TINT_ATTR, !!vars);
      });
      return dispose;
    });

    onCleanup(() => {
      dispose();
      stopWatching();
      for (const p of [TINT_PREF, TINT_ANGLE_PREF]) {
        Services.prefs.removeObserver(p, tintObserver);
      }
      for (const name of TINT_VARS) root.style.removeProperty(name);
      root.removeAttribute(TINT_ATTR);
      modeObserver.disconnect();
      globalThis.removeEventListener("DOMContentLoaded", onPageLoad, true);
      paintRoot(root, null, false);
      root.removeAttribute(ATTR);
    });
  }
}
