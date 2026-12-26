/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The translator's panel (#101). However it is opened (by itself, the main
// menu, the site tools panel) it sits at the window's top right: under the
// main menu button, or in the page's corner when that button is out of
// sight (compact mode, full screen). "Always translate" and "Never
// translate" are also two switches in the panel; each one runs the gear
// menu's own item, whose label and state it mirrors.

const PANEL_ID = "full-page-translations-panel";
const VIEW_ID = "full-page-translations-panel-view-default";
const CHOICES = [
  "always-translate-language-menuitem",
  "never-translate-language-menuitem",
];

type Anchored = Element & {
  moveToAnchor(a: Element, position: string, x: number, y: number): void;
};

export function translatePanel(win: Window & typeof globalThis): () => void {
  const doc = win.document;

  const place = (panel: Anchored) => {
    const root = doc.documentElement!;
    const barHides = root.getAttribute("hune-compact") === "true" &&
      root.getAttribute("hune-compact-mode") !== "left";
    const menu = doc.getElementById("PanelUI-menu-button");
    const box = menu?.getBoundingClientRect();
    if (menu && box && !barHides && box.width > 0 && box.bottom > 0) {
      panel.moveToAnchor(menu, "bottomright topright", 0, 0);
      return;
    }
    const page = doc.getElementById("browser");
    if (page) panel.moveToAnchor(page, "topright topright", -8, 8);
  };

  let watch: MutationObserver | null = null;
  const switches = (panel: Element) => {
    const view = panel.querySelector(`#${VIEW_ID}`) ??
      doc.getElementById(VIEW_ID);
    const content = view?.querySelector(".translations-panel-content");
    if (!content || content.querySelector(".hune-translate-choices")) return;
    const group = doc.createElement("div");
    group.className = "hune-translate-choices";
    const rows = CHOICES.map((name) => {
      const row = doc.createElement("button");
      row.type = "button";
      row.className = "hune-translate-choice";
      row.setAttribute("role", "switch");
      const label = doc.createElement("span");
      row.append(label, doc.createElement("i"));
      row.addEventListener("click", () => {
        (doc.querySelector(`menuitem.${name}`) as
          | (Element & { doCommand(): void })
          | null)?.doCommand();
      });
      group.append(row);
      return { name, row, label };
    });
    content.append(group);
    const sync = () => {
      for (const { name, row, label } of rows) {
        const item = doc.querySelector(`menuitem.${name}`);
        const text = item?.getAttribute("label") ?? "";
        if (label.textContent !== text) label.textContent = text;
        row.setAttribute(
          "aria-checked",
          String(item?.hasAttribute("checked") ?? false),
        );
        row.hidden = !text || !!item?.hasAttribute("disabled");
      }
    };
    watch = new win.MutationObserver(sync);
    for (const name of CHOICES) {
      const item = doc.querySelector(`menuitem.${name}`);
      if (item) watch.observe(item, { attributes: true });
    }
    sync();
  };

  const onShowing = (e: Event) => {
    const panel = e.target as Anchored;
    if (panel.id !== PANEL_ID) return;
    switches(panel);
    place(panel);
  };
  doc.addEventListener("popupshowing", onShowing);
  return () => {
    doc.removeEventListener("popupshowing", onShowing);
    watch?.disconnect();
    doc.querySelector(".hune-translate-choices")?.remove();
  };
}
