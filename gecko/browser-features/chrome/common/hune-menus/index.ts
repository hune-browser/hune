/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Menus as you want them: the page and tab menu items listed in Settings >
// Menus can be hidden one by one (pref hune.menus.hidden). A style sheet
// hides them, so Firefox's own logic for showing items keeps working.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { tr } from "../hune-theme/locale.ts";
import {
  fixAccessKey,
  hiddenIds,
  hidingRules,
  type MenuTarget,
  showTranslatePage,
} from "./rules.ts";
import { HIDDEN_PREF, STYLE_ID, TRANSLATE_PAGE_ID } from "./types.ts";

@noraComponent(import.meta.hot)
export default class HuneMenus extends NoraComponentBase {
  init(): void {
    const style = document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "style",
    ) as HTMLStyleElement;
    style.id = STYLE_ID;
    document.head?.append(style) ?? document.documentElement.append(style);

    const apply = () => {
      style.textContent = hidingRules(
        hiddenIds(Services.prefs.getStringPref(HIDDEN_PREF, "")),
      );
    };
    apply();
    const observer = { observe: apply };
    Services.prefs.addObserver(HIDDEN_PREF, observer);

    // Items Hune renamed (or Floorp added) can keep an access key that is
    // not in their label; Firefox then adds "(M)" to the label. Each menu
    // gets keys from its labels as it opens (hidden items too: Firefox
    // decides what shows after this runs).
    const onShowing = (e: Event) => {
      const popup = e.target as Element | null;
      if (popup?.localName !== "menupopup") return;
      const items = [...popup.children].filter((c) =>
        c.localName === "menuitem" || c.localName === "menu"
      );
      const taken = new Set(
        items.map((c) => (c.getAttribute("accesskey") ?? "").toLowerCase())
          .filter(Boolean),
      );
      for (const item of items) {
        const key = item.getAttribute("accesskey") ?? "";
        const label = item.getAttribute("label") ?? "";
        const fixed = fixAccessKey(label, key, taken);
        if (fixed === key) continue;
        taken.delete(key.toLowerCase());
        if (fixed) {
          taken.add(fixed.toLowerCase());
          item.setAttribute("accesskey", fixed);
        } else item.removeAttribute("accesskey");
      }
    };
    document.addEventListener("popupshowing", onShowing, true);

    // "Translate page" in the page's menu, above "Translate selection"
    // (#101): it runs the same command as the main menu's entry, which
    // Firefox hides or disables for the pages it cannot translate.
    const page = document.getElementById("contentAreaContextMenu");
    const translate = document.createXULElement("menuitem");
    translate.id = TRANSLATE_PAGE_ID;
    translate.setAttribute("label", tr("Translate page"));
    translate.hidden = true;
    translate.addEventListener("command", () => {
      (document.getElementById("cmd_translate") as
        | (XULElement & { doCommand(): void })
        | null)?.doCommand();
    });
    const before = document.getElementById("context-translate-selection");
    if (before) before.before(translate);
    else page?.append(translate);
    const onPageMenu = (e: Event) => {
      if (e.target !== page) return;
      const command = document.getElementById("cmd_translate");
      const target = (globalThis as unknown as {
        gContextMenu?: MenuTarget;
      }).gContextMenu;
      translate.hidden = !showTranslatePage(
        target,
        !command || !!command.hidden,
        !command || command.hasAttribute("disabled"),
      );
    };
    page?.addEventListener("popupshowing", onPageMenu);

    onCleanup(() => {
      page?.removeEventListener("popupshowing", onPageMenu);
      translate.remove();
      document.removeEventListener("popupshowing", onShowing, true);
      Services.prefs.removeObserver(HIDDEN_PREF, observer);
      style.remove();
    });
  }
}
