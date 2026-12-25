// SPDX-License-Identifier: MPL-2.0
//
// Phase "explore" of hune/autotest.ts (docs/autotest.md): drives a real Hune
// window through Marionette and opens everything that can be reached: every
// menu (app menu, sidebar, tab, space, folder, bookmarks, layout), Hune's
// pages (Settings section by section with each control switched and put
// back, new tab, the welcome steps, translations, error pages, about:
// pages), Ctrl+T, Ctrl+B, Ctrl+1..9, the layout menu's modes, sidebar side,
// address bar place, window sizes, private window, split view, folders, tab
// sleep, zoom, find bar, downloads, sidebars, DevTools and responsive mode.
// After each action: console errors of Hune's and Floorp's layers, layout
// rules (hune/autotest-browser.ts LAYOUT), processes and memory, a
// screenshot. Round trips must come back where they started.
//
//   deno run -A hune/qa-explore.ts --bin <Hune folder> --out <dir>
//       [--quiet] [--quick] [--resume] [--step explore]

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import { closeOtherTabs, openTab, type Session } from "./qa-core.ts";
import { pageList, tinyPdf } from "./qa-pages.ts";
import { TRANSLATIONS_AS_SHIPPED, translationsOff } from "./qa-rc6pages.ts";
import { huneToAbout } from "../browser-features/chrome/common/hune-pages/url.ts";
import {
  chrome,
  close,
  exec,
  fixtureServer,
  geometry,
  geometryDiff,
  LAYOUT,
  memory,
  MOUSE,
  now,
  open,
  type PhaseOptions,
  ping,
  press,
  Progress,
  Recorder,
  runPhase,
  shot,
  sleep,
  withTimeout,
  writePhase,
} from "./autotest-browser.ts";

/** Labels that never belong in Hune's menus (AGENTS.md). */
const OTHER_BRAND = /\b(floorp|firefox|noraneko|mozilla)\b/i;

/** Controls never switched by the explorer: they leave the page or the machine. */
const DANGER =
  /restart|redémarr|hardware|accélération|acceleration|default browser|par défaut|sync|delete|supprim|clear|effacer|ublock|reset|réinit|remove|retirer|erase|forget|oublier|sign|connexion|password|mot de passe|import|export|update|mise à jour|language|langue|sprache|proxy|dns|telemetry|download folder/i;

export const POPUPS_OPEN = `
  return [...document.querySelectorAll("menupopup, panel")]
    .filter((p) => p.state === "open" || p.state === "showing")
    .map((p) => p.id || p.localName);
`;

export const CLOSE_POPUPS = `
  for (const p of document.querySelectorAll("menupopup, panel")) {
    if (p.state === "open" || p.state === "showing") { try { p.hidePopup(); } catch (_) {} }
  }
  try { PanelUI.hide(); } catch (_) {}
  return true;
`;

/** A pref as it was: its user value, or null when it had none. */
type PrefValue = { value: boolean | string } | null;

/** Sets a boolean or string pref; returns what it was (PrefValue). */
export const PREF_SET = `
  const [name, value] = arguments;
  const P = Services.prefs;
  const bool = typeof value === "boolean";
  const was = P.prefHasUserValue(name)
    ? { value: bool ? P.getBoolPref(name) : P.getStringPref(name) }
    : null;
  if (bool) P.setBoolPref(name, value); else P.setStringPref(name, value);
  return was;
`;

/** Puts a pref back as PREF_SET found it. */
export const PREF_RESTORE = `
  const [name, was] = arguments;
  const P = Services.prefs;
  if (!was) P.clearUserPref(name);
  else if (typeof was.value === "boolean") P.setBoolPref(name, was.value);
  else P.setStringPref(name, was.value);
  return true;
`;

/** A right click on an element (or a point of it), the way Hune's menus listen. */
export const CONTEXT = MOUSE + `
  const [sel, where, how] = arguments;
  const el = document.querySelector(sel);
  if (!el) return "missing";
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return "hidden";
  let x = r.left + Math.min(r.width / 2, 40);
  const y = where === "bottom" ? r.bottom - Math.min(40, r.height / 4) : r.top + r.height / 2;
  // "empty": a point of the bar with no button, field or item under it.
  if (where === "empty") {
    const busy = "#urlbar, toolbarbutton, toolbaritem, .titlebar-buttonbox, input";
    let found = false;
    for (let px = r.left + 4; px < r.right - 4; px += 6) {
      const t = document.elementFromPoint(px, y);
      if (t && el.contains(t) && !t.closest(busy)) { x = px; found = true; break; }
    }
    if (!found) return "no empty spot";
  }
  if (how === "native") {
    mouse("mousedown", x, y, 2);
    mouse("contextmenu", x, y, 2);
    mouse("mouseup", x, y, 2);
    return "native";
  }
  const target = document.elementFromPoint(x, y) ?? el;
  target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true,
    button: 2, buttons: 2, clientX: x, clientY: y,
    screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y, view: window }));
  return "dom:" + (target.id || target.localName);
`;

export const MENU_READ = `
  const p = document.getElementById(arguments[0]) ?? document.querySelector(arguments[0]);
  if (!p) return null;
  // Fluent fills labels after the popup shows: wait for it, not the clock.
  try { await document.l10n?.translateFragment(p); } catch (_) {}
  const items =[...p.children].filter((e) => !e.hidden && e.localName !== "menuseparator" &&
    getComputedStyle(e).display !== "none")
    .map((e) => ({ id: e.id, tag: e.localName, l10n: e.getAttribute("data-l10n-id") ?? "", label: e.getAttribute("label") ?? e.textContent.trim().slice(0, 60),
      disabled: e.hasAttribute("disabled") && e.getAttribute("disabled") !== "false" }));
  // An entry Fluent has not filled yet: its message, read from the window's
  // own strings. Empty only when the string is really missing.
  for (const e of p.children) {
    const it = items.find((x) => x.id === e.id && x.l10n === (e.getAttribute("data-l10n-id") ?? ""));
    if (!it || it.label.trim() || !it.l10n || !document.l10n) continue;
    try {
      const [msg] = await document.l10n.formatMessages([{ id: it.l10n, args: document.l10n.getAttributes(e).args ?? {} }]);
      it.label = msg?.attributes?.find((a) => a.name === "label")?.value ?? msg?.value ?? "";
      it.fromFluent = true;
    } catch (_) {}
  }
  const r = p.getOuterScreenRect ? p.getOuterScreenRect() : p.getBoundingClientRect();
  return { items, height: Math.round(r.height), width: Math.round(r.width), avail: screen.availHeight };
`;

const SUBMENUS = `
  const p = document.getElementById(arguments[0]) ?? document.querySelector(arguments[0]);
  return [...(p?.children ?? [])].filter((e) => e.localName === "menu" && !e.hidden).map((e, i) => e.id || "#" + i);
`;

const OPEN_SUBMENU = `
  const [popup, id] = arguments;
  const p = document.getElementById(popup) ?? document.querySelector(popup);
  const menus = [...p.children].filter((e) => e.localName === "menu" && !e.hidden);
  const m = id.startsWith("#") ? menus[Number(id.slice(1))] : document.getElementById(id);
  if (!m) return null;
  m.openMenu(true);
  await new Promise((r) => setTimeout(r, 400));
  const sub = m.menupopup ?? m.querySelector("menupopup");
  const out = sub ? { state: sub.state, items: [...sub.children].filter((e) => !e.hidden && e.localName !== "menuseparator")
    .map((e) => e.getAttribute("label") ?? "") } : null;
  m.openMenu(false);
  return out;
`;

/** Switches every safe control of a part of a page, then puts it back. */
export const TOGGLE = `
  const [rootSel, danger, max] = arguments;
  const root = document.querySelector(rootSel) ?? document.body;
  const re = new RegExp(danger, "i");
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  // Hune's switches and lists are named by another element.
  const named = (el) => document.getElementById((el.matches(".hui-select") ? el.querySelector("button") : el)
    ?.getAttribute("aria-labelledby") ?? "")?.textContent || null;
  const label = (el) => (named(el) ?? el.closest("label")?.textContent ?? el.getAttribute("aria-label") ??
    el.closest(".row, .setting, .srow, li, section")?.querySelector("h3, .t, .title, .label, span")?.textContent ?? el.id ?? "").trim().slice(0, 80);
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.disabled; };
  const out = [];
  const controls = [...root.querySelectorAll('input[type=checkbox], [role=switch], input[type=radio], .hui-select')]
    .filter(shown).slice(0, max);
  const groupsDone = new Set();
  for (const el of controls) {
    const name = label(el);
    if (re.test(name)) { out.push({ name, kind: "skipped" }); continue; }
    try {
      el.scrollIntoView({ block: "center" });
      if (el.matches(".hui-select")) {
        const before = el.value;
        const button = el.querySelector(".select") ?? el;
        button.click(); await wait(150);
        const opts = [...document.querySelectorAll(".hui-list [role=option]")];
        const other = opts.find((o) => (o.dataset.value ?? o.getAttribute("value")) !== before) ?? opts[1];
        if (!other) { button.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); out.push({ name, kind: "select", options: opts.length }); continue; }
        other.click(); await wait(250);
        const changed = el.value !== before;
        button.click(); await wait(150);
        const back = [...document.querySelectorAll(".hui-list [role=option]")]
          .find((o) => (o.dataset.value ?? o.getAttribute("value")) === before);
        back?.click(); await wait(250);
        out.push({ name, kind: "select", changed, restored: el.value === before });
      } else if (el.type === "radio") {
        if (groupsDone.has(el.name)) continue;
        groupsDone.add(el.name);
        const group = [...root.querySelectorAll('input[type=radio][name="' + el.name + '"]')].filter(shown);
        const was = group.find((g) => g.checked);
        for (const g of group) { g.click(); await wait(200); }
        was?.click(); await wait(250);
        out.push({ name, kind: "radio", options: group.length, restored: !was || was.checked });
      } else {
        const before = el.matches("[role=switch]") ? el.getAttribute("aria-checked") : el.checked;
        el.click(); await wait(250);
        const mid = el.matches("[role=switch]") ? el.getAttribute("aria-checked") : el.checked;
        el.click(); await wait(250);
        const after = el.matches("[role=switch]") ? el.getAttribute("aria-checked") : el.checked;
        out.push({ name, kind: "switch", changed: mid !== before, restored: after === before });
      }
    } catch (e) {
      out.push({ name, kind: "error", error: String(e) });
    }
  }
  return out;
`;

const SAFE_DANGER = DANGER.source;

export async function explore(o: PhaseOptions): Promise<void> {
  const t0 = Date.now();
  const out = o.out;
  const shots = path.join(out, "shots");
  const rec = new Recorder("explore");
  const progress = new Progress(
    path.join(out, "explore-progress.jsonl"),
    o.resume,
  );
  const pdf = tinyPdf("Hune autotest");
  const site = fixtureServer(pdf);
  const metrics: {
    actions: Array<Record<string, unknown>>;
    menus: Record<string, unknown>;
    settings: Record<string, unknown>;
    restarts: number;
  } = { actions: [], menus: {}, settings: {}, restarts: 0 };
  let s: Session = await open(o);
  let exited = false;
  const watch = (x: Session) => void x.child.status.then(() => exited = true);
  watch(s);
  const save = (skipped?: string) =>
    writePhase(out, {
      phase: "explore",
      ok: !rec.failed(),
      ...(skipped ? { skipped } : {}),
      seconds: (Date.now() - t0) / 1000,
      findings: rec.findings,
      metrics,
      notes: rec.notes(),
    });

  const restart = async (why: string) => {
    metrics.restarts++;
    await close(s);
    s = await open(o);
    exited = false;
    watch(s);
    rec.add("session", `Hune restarted after: ${why}`, "blocks daily use");
  };

  /** One action: timed, watched, then checked and photographed. */
  const act = async (
    name: string,
    fn: (m: MarionetteClient) => Promise<void>,
    opts: { timeout?: number; layout?: boolean } = {},
  ) => {
    if (progress.done.has(name)) return;
    progress.mark(name, "start");
    const started = Date.now();
    let since = Date.now();
    try {
      since = await now(s.m);
    } catch { /* checked below */ }
    let ok = true;
    let timedOut = false;
    try {
      await withTimeout(fn(s.m), opts.timeout ?? 90_000, name);
    } catch (e) {
      ok = false;
      timedOut = /no answer in/.test(String(e));
      rec.add("action", `"${name}" did not complete`, "visible bug", {
        action: name,
        error: e instanceof Error
          ? `${e.message}\n${e.stack ?? ""}`
          : String(e),
      });
    }
    if (exited) {
      rec.add("crash", `Hune exited during "${name}"`, "blocks daily use", {
        action: name,
      });
      await restart(`exit during ${name}`);
    } else if (timedOut || !(await ping(s.m))) {
      if (!timedOut) {
        rec.add(
          "hang",
          `Hune stopped answering during "${name}"`,
          "blocks daily use",
          {
            action: name,
          },
        );
      }
      await restart(`${timedOut ? "timeout" : "hang"} in ${name}`);
    }
    const file = await shot(
      s.m,
      shots,
      `${String(metrics.actions.length).padStart(3, "0")}-${name}`,
    );
    await rec.after(s.m, name, since, {
      screenshot: file,
      layout: opts.layout,
    });
    const mem = await memory(s.m).catch(() => null);
    metrics.actions.push({
      action: name,
      ok,
      ms: Date.now() - started,
      processes: mem?.processes ?? null,
      mb: mem?.mb ?? null,
      screenshot: file ? path.relative(out, file) : "",
    });
    try {
      await chrome(s.m, CLOSE_POPUPS);
    } catch { /* next action restarts if needed */ }
    progress.mark(name, ok ? "done" : "failed");
    save();
  };

  /** What the last right click hit, for the finding: "missing", "dom:<target>"... */
  let lastContext: string[] = [];
  /** Opens a context menu on `sel`; the popup that opened, or null. */
  const contextMenu = async (
    m: MarionetteClient,
    sel: string,
    where = "center",
  ): Promise<string | null> => {
    const before: string[] = await chrome(m, POPUPS_OPEN);
    lastContext = [];
    // A trusted right click first, as a user's: Firefox loads some menus'
    // strings on real pointer events only (the tab menu's, tab-menu.ts), so
    // a menu opened by a script event alone could read blank. The DOM event
    // is the fallback for a target the synthesized click misses.
    for (const how of ["native", "dom"]) {
      const sent: string = await chrome(m, CONTEXT, [sel, where, how]);
      lastContext.push(sent);
      if (["missing", "hidden", "no empty spot"].includes(sent)) return null;
      for (let i = 0; i < 8; i++) {
        await sleep(150);
        const now: string[] = await chrome(m, POPUPS_OPEN);
        const fresh = now.filter((p) => !before.includes(p));
        if (fresh.length) return fresh[0];
      }
    }
    return null;
  };

  /** Reads a menu, its submenus, checks it, and photographs it. */
  const checkMenu = async (
    m: MarionetteClient,
    name: string,
    popup: string,
  ) => {
    const read = await chrome<
      {
        items: {
          id: string;
          tag?: string;
          l10n?: string;
          label: string;
          disabled: boolean;
        }[];
        height: number;
        avail: number;
      } | null
    >(m, MENU_READ, [popup]);
    const subs: string[] = await chrome(m, SUBMENUS, [popup]);
    const subItems: Record<string, unknown> = {};
    for (const id of subs.slice(0, 8)) {
      subItems[id] = await chrome(m, OPEN_SUBMENU, [popup, id]).catch((e) =>
        String(e)
      );
    }
    metrics.menus[name] = { popup, ...read, submenus: subItems };
    if (!read || !read.items.length) {
      rec.add(
        "menus",
        `the ${name} menu (${popup}) opens empty`,
        "visible bug",
        { action: name },
      );
      return;
    }
    if (read.height > read.avail * 0.7) {
      rec.add(
        "menus",
        `the ${name} menu is taller than 70 % of the screen`,
        "visible bug",
        {
          action: name,
          error: `${read.height} px of ${read.avail}`,
        },
      );
    }
    const labels = read.items.map((i) => i.label);
    for (const l of labels.filter((l) => OTHER_BRAND.test(l))) {
      rec.add(
        "menus",
        `the ${name} menu names another product: ${l}`,
        "visible bug",
        { action: name },
      );
    }
    for (const l of labels.filter((l, i) => l && labels.indexOf(l) !== i)) {
      rec.add("menus", `the ${name} menu lists "${l}" twice`, "cosmetic", {
        action: name,
      });
    }
    const unlabelled = read.items.filter((i) => !i.label.trim());
    if (unlabelled.length) {
      rec.add(
        "menus",
        `the ${name} menu has an entry without a label`,
        "visible bug",
        {
          action: name,
          error: unlabelled.map((i) =>
            `${i.tag ?? ""}#${i.id || "?"}${i.l10n ? ` (l10n ${i.l10n})` : ""}`
          ).join(
            "\n",
          ),
        },
      );
    }
  };

  const menuAction = (
    name: string,
    sel: string,
    where = "center",
    expect?: RegExp,
  ) =>
    act(`menu-${name}`, async (m) => {
      const popup = await contextMenu(m, sel, where);
      if (!popup) {
        rec.add("menus", `right click on ${sel} opens no menu`, "visible bug", {
          action: `menu-${name}`,
          error: `clicks sent: ${lastContext.join(", ")}`,
        });
        return;
      }
      if (expect && !expect.test(popup)) {
        rec.add(
          "menus",
          `right click on ${sel} opens ${popup}, not the expected menu`,
          "visible bug",
        );
      }
      await shot(m, shots, `menu-${name}`);
      await checkMenu(m, name, popup);
    });

  /** A page in a tab of its own; true once ready. */
  const page = async (m: MarionetteClient, url: string, ready?: string) => {
    await openTab(m, url);
    const ok = await pollContent(
      m,
      ready ?? "return document.readyState === 'complete';",
      30,
    );
    return ok;
  };
  const pollContent = async (
    m: MarionetteClient,
    script: string,
    seconds: number,
  ) => {
    for (let i = 0; i < seconds * 4; i++) {
      try {
        await m.setContext("content");
        if (await exec(m, script)) return true;
      } catch { /* navigating */ }
      await sleep(250);
    }
    return false;
  };
  const reset = async (m: MarionetteClient) => {
    await chrome(m, CLOSE_POPUPS);
    await closeOtherTabs(m);
  };

  try {
    await act("start", async (m) => {
      await openTab(m, `${site.base}/article`);
      await sleep(1500);
    });

    for (const theme of ["day", "night"]) {
      await act(`theme-${theme}`, async (m) => {
        await chrome(
          m,
          `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);`,
          [theme],
        );
        await sleep(1200);
      });
    }
    await chrome(
      s.m,
      `Services.prefs.setStringPref("hune.theme.mode", "day");`,
    );

    // ---- menus
    await act("menu-app", async (m) => {
      await chrome(m, "PanelUI.show(); return true;");
      await sleep(800);
      const state = await chrome<string>(m, "return PanelUI.panel.state;");
      if (state !== "open") {
        rec.add("menus", "the app menu does not open", "blocks daily use", {
          action: "menu-app",
          error: state,
        });
        return;
      }
      const entries = await chrome<string[]>(
        m,
        `return [...PanelUI.mainView.querySelectorAll("toolbarbutton")].filter((b) => b.getBoundingClientRect().width > 0)
          .map((b) => b.getAttribute("label") ?? b.id);`,
      );
      metrics.menus.app = entries;
      for (const l of entries.filter((l) => OTHER_BRAND.test(l))) {
        rec.add(
          "menus",
          `the app menu names another product: ${l}`,
          "visible bug",
        );
      }
      if (entries.some((l) => /zoom/i.test(l))) {
        rec.add(
          "menus",
          "the app menu still has a zoom row (RC6 E1)",
          "cosmetic",
        );
      }
    });
    await menuAction(
      "sidebar",
      "#sidebar-container, #sidebar-main",
      "bottom",
      /layout|sidebar|hune/i,
    );
    await menuAction("topbar", "#nav-bar", "empty", /layout/i);
    await act("menu-tab", async (m) => {
      await chrome(
        m,
        `const menu = document.getElementById("tabContextMenu");
         window.__qaMenu = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         menu.openPopup(gBrowser.selectedTab, "after_start", 0, 0, true);`,
      );
      await withTimeout(
        chrome(m, "return window.__qaMenu.then(() => true);"),
        5000,
        "tab menu",
      );
      await checkMenu(m, "tab", "tabContextMenu");
      const labels =
        ((metrics.menus.tab as { items?: { label: string }[] })?.items ?? [])
          .map((i) => i.label);
      if (!labels.some((l) => /sleep|veille|unload|décharger/i.test(l))) {
        rec.add(
          "menus",
          "the tab menu has no sleep entry (RC6 B5)",
          "visible bug",
        );
      }
    });
    await act("menu-space", async (m) => {
      const opened = await chrome<boolean>(
        m,
        `const n = document.querySelector("#hune-spaces .hune-spaces-name");
         if (!n) return false; n.click(); return true;`,
      );
      await sleep(500);
      const popups: string[] = await chrome(m, POPUPS_OPEN);
      const popup = popups.find((p) => /space/i.test(p)) ?? popups[0];
      if (!opened || !popup) {
        rec.add("menus", "the space name opens no menu", "visible bug");
        return;
      }
      await checkMenu(m, "space", popup);
    });
    await act("space-editor", async (m) => {
      await chrome(
        m,
        `document.querySelector("#hune-spaces .hune-spaces-name")?.click();`,
      );
      await sleep(500);
      const clicked = await chrome<string>(
        m,
        `const menu = document.getElementById("hune-spaces-menu");
         const item = [...(menu?.querySelectorAll("menuitem") ?? [])].find((i) => /edit|modif|bearbeit|rename|renomm/i.test((i.id || "") + (i.getAttribute("label") || "")));
         if (!item) return "";
         item.doCommand ? item.doCommand() : item.click();
         menu.hidePopup();
         return item.id || item.getAttribute("label");`,
      );
      await sleep(800);
      const card = await chrome<
        { shown: boolean; inside: boolean; popups: number } | null
      >(
        m,
        `const c = document.getElementById("hune-space-card");
         if (!c) return null;
         const r = c.getBoundingClientRect();
         return { shown: r.width > 0, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
           popups: document.querySelectorAll("#hune-space-card menupopup, #hune-space-card panel").length };`,
      );
      metrics.menus.spaceEditor = { clicked, card };
      if (!clicked || !card?.shown) {
        rec.add(
          "menus",
          "the space editor card does not open from the space menu",
          "visible bug",
          {
            error: JSON.stringify({ clicked, card }),
          },
        );
      } else if (!card.inside) {
        rec.add(
          "layout",
          "the space editor card is cut by the window",
          "visible bug",
        );
      }
      await shot(m, shots, "space-editor");
      await press(m, "escape");
    });
    await act("menu-bookmarks", async (m) => {
      await chrome(
        m,
        `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: arguments[0], title: "Autotest" });
         // The pref alone is read at startup: show the bar as the menu does.
         setToolbarVisibility(document.getElementById("PersonalToolbar"), "always", false);
         return true;`,
        [`${site.base}/bookmarked`],
      );
      // The bar builds its buttons once shown: wait for the bookmark.
      let bar: { shown: boolean; collapsed: boolean; buttons: number } = {
        shown: false,
        collapsed: true,
        buttons: 0,
      };
      for (let i = 0; i < 20 && !bar.buttons; i++) {
        await sleep(400);
        bar = await chrome(
          m,
          `const t = document.getElementById("PersonalToolbar");
           return { shown: !!t && t.getBoundingClientRect().height > 0,
             collapsed: !!t && (t.collapsed || t.hasAttribute("collapsed")),
             buttons: document.querySelectorAll("#PlacesToolbarItems toolbarbutton").length };`,
        );
      }
      if (!bar.buttons) {
        rec.add(
          "bookmarks",
          "a bookmark added to the bookmarks bar (shown: always) does not appear on it",
          "visible bug",
          { error: JSON.stringify(bar) },
        );
        return;
      }
      const popup = await contextMenu(m, "#PlacesToolbarItems toolbarbutton");
      if (!popup) {
        rec.add(
          "menus",
          "right click on a bookmark of the bar opens no menu",
          "visible bug",
          { error: `clicks sent: ${lastContext.join(", ")}` },
        );
        return;
      }
      await checkMenu(m, "bookmarks", popup);
    });
    await act("bookmarks-bar-toggle", async (m) => {
      const g0 = await geometry(m);
      await press(m, "ctrl+shift+b");
      await sleep(800);
      await press(m, "ctrl+shift+b");
      // Past any transition: only a lasting shift counts.
      await sleep(1800);
      const diff = geometryDiff(g0, await geometry(m));
      if (diff.length) {
        rec.add(
          "roundtrip",
          "Ctrl+Shift+B twice does not give the same window back",
          "visible bug",
          {
            error: diff.join("\n"),
          },
        );
      }
    });

    // ---- folders
    await act("folder-create", async (m) => {
      const id = await chrome<string>(
        m,
        `const [base] = arguments;
         const tabs = [1, 2, 3].map((i) => gBrowser.addTrustedTab(base + "/f" + i, { inBackground: true }));
         await new Promise((r) => setTimeout(r, 1500));
         const g = gBrowser.addTabGroup(tabs, { label: "Autotest", insertBefore: tabs[0] });
         await new Promise((r) => setTimeout(r, 800));
         return g.id;`,
        [site.base],
      );
      const n = await chrome<number>(
        m,
        "return gBrowser.getAllTabGroups().length;",
      );
      if (!id || n < 1) {
        rec.add("folders", "a folder could not be made", "visible bug");
      }
    });
    await menuAction(
      "folder",
      "tab-group .tab-group-label-container",
      "center",
      /folder/i,
    );
    await act("folder-editor", async (m) => {
      const opened = await chrome<string>(
        m,
        `const label = document.querySelector("tab-group .tab-group-label-container");
         if (!label) return "no folder";
         label.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, screenX: 200, screenY: 200 }));
         await new Promise((r) => setTimeout(r, 400));
         const menu = document.getElementById("hune-folder-menu");
         const item = [...(menu?.querySelectorAll("menuitem") ?? [])].find((i) => /edit|modif|rename|renomm|look|apparence/i.test((i.id || "") + (i.getAttribute("label") || "")));
         if (!item) { menu?.hidePopup(); return "no edit entry"; }
         item.doCommand ? item.doCommand() : item.click();
         menu.hidePopup();
         await new Promise((r) => setTimeout(r, 600));
         return document.querySelector("#hune-folder-editor .hfe-card") ? "open" : "no editor";`,
      );
      if (opened !== "open") {
        rec.add(
          "folders",
          `the folder editor does not open (${opened})`,
          "visible bug",
        );
        return;
      }
      await shot(m, shots, "folder-editor");
      const filled = await chrome<string>(
        m,
        `const card = document.querySelector("#hune-folder-editor .hfe-card");
         const field = card.querySelector(".hfe-name");
         field.value = "Autotest renamed"; field.dispatchEvent(new Event("input"));
         const custom = card.querySelector(".hfe-color-custom");
         if (custom) { custom.click(); const h = card.querySelector(".hfe-hex"); if (h) { h.value = "#3a7d5c"; h.dispatchEvent(new Event("input")); } }
         card.querySelector(".hfe-icon:not(.selected)")?.click();
         card.querySelector(".hfe-ok")?.click();
         await new Promise((r) => setTimeout(r, 600));
         return gBrowser.getAllTabGroups()[0]?.label ?? "";`,
      );
      if (filled !== "Autotest renamed") {
        rec.add(
          "folders",
          "the folder editor does not rename the folder",
          "visible bug",
          { error: filled },
        );
      }
    });
    await act("folder-fold", async (m) => {
      const r = await chrome<{ hidden: boolean; back: boolean }>(
        m,
        `const g = gBrowser.getAllTabGroups()[0];
         if (!g) return { hidden: false, back: false };
         g.collapsed = true; await new Promise((r) => setTimeout(r, 700));
         const hidden = g.tabs.filter((t) => t !== gBrowser.selectedTab).every((t) => t.getBoundingClientRect().height === 0 || !t.checkVisibility());
         g.collapsed = false; await new Promise((r) => setTimeout(r, 700));
         return { hidden, back: g.tabs.every((t) => t.getBoundingClientRect().height > 0) };`,
      );
      if (!r.hidden) {
        rec.add(
          "folders",
          "folding a folder leaves its tabs shown",
          "visible bug",
        );
      }
      if (!r.back) {
        rec.add(
          "folders",
          "unfolding a folder does not show its tabs again",
          "visible bug",
        );
      }
    });
    await act("folder-add-tab", async (m) => {
      const n = await chrome<number>(
        m,
        `const g = gBrowser.getAllTabGroups()[0];
         const t = gBrowser.addTrustedTab(arguments[0] + "/moved", { inBackground: true });
         await new Promise((r) => setTimeout(r, 600));
         g.addTabs([t]);
         await new Promise((r) => setTimeout(r, 500));
         return g.tabs.length;`,
        [site.base],
      );
      if (n < 4) {
        rec.add(
          "folders",
          "a tab moved into a folder is not in it",
          "visible bug",
          { error: String(n) },
        );
      }
    });
    await act("folder-delete-undo", async (m) => {
      const r = await chrome<Record<string, unknown>>(
        m,
        `const undoPrefs = Services.prefs.getChildList("hune.").filter((p) => /undo/i.test(p) &&
           Services.prefs.getPrefType(p) === Services.prefs.PREF_BOOL);
         for (const p of undoPrefs) Services.prefs.setBoolPref(p, true);
         const before = gBrowser.getAllTabGroups().length;
         const label = document.querySelector("tab-group .tab-group-label-container");
         label?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, screenX: 200, screenY: 200 }));
         await new Promise((r) => setTimeout(r, 400));
         const menu = document.getElementById("hune-folder-menu");
         // "Delete folder and close its tabs", not "Delete folder, keep the tabs".
         const item = document.getElementById("hune-folder-delete");
         if (!item) { menu?.hidePopup(); return { undoPrefs, before, error: "no delete entry" }; }
         item.doCommand ? item.doCommand() : item.click();
         menu.hidePopup();
         await new Promise((r) => setTimeout(r, 900));
         const deleted = gBrowser.getAllTabGroups().length;
         const toast = [...document.querySelectorAll("#hune-toast")]
           .find((e) => e.getBoundingClientRect().width > 0);
         const undo = toast?.querySelector(".hune-toast-button");
         undo?.click();
         await new Promise((r) => setTimeout(r, 900));
         return { undoPrefs, before, deleted, toast: !!toast, undone: gBrowser.getAllTabGroups().length };`,
      );
      metrics.menus.folderDelete = r;
      if (r.error) {
        rec.add("folders", `deleting a folder: ${r.error}`, "visible bug");
      } else if (Number(r.deleted) >= Number(r.before)) {
        rec.add(
          "folders",
          "the folder menu's delete leaves the folder",
          "visible bug",
          { error: JSON.stringify(r) },
        );
      } else if ((r.undoPrefs as string[]).length && !r.toast) {
        rec.add(
          "folders",
          "no undo toast after deleting a folder with the undo pref on",
          "visible bug",
          {
            error: JSON.stringify(r),
          },
        );
      } else if (r.toast && Number(r.undone) < Number(r.before)) {
        rec.add(
          "folders",
          "the undo toast does not bring the folder back",
          "visible bug",
          { error: JSON.stringify(r) },
        );
      }
    });
    await act("reset-1", reset);

    // ---- keys and modes
    await act("ctrl-t-launcher", async (m) => {
      const n0 = await chrome<number>(m, "return gBrowser.tabs.length;");
      await press(m, "ctrl+t");
      await sleep(900);
      const st = await chrome<{ tabs: number; launcher: string }>(
        m,
        // hune-launcher: the root's attribute while the launcher is open.
        `return { tabs: gBrowser.tabs.length,
           launcher: document.documentElement.hasAttribute("hune-launcher") ? "hune-launcher" : "" };`,
      );
      await shot(m, shots, "ctrl-t");
      if (st.tabs === n0 && !st.launcher) {
        rec.add(
          "keys",
          "Ctrl+T opens neither a tab nor the launcher",
          "blocks daily use",
        );
      }
      await press(m, "escape");
      await sleep(600);
      const after = await chrome<string>(
        m,
        `return document.documentElement.hasAttribute("hune-launcher") ? "hune-launcher" : "";`,
      );
      if (st.launcher && after) {
        rec.add(
          "keys",
          "Escape does not close the Ctrl+T launcher",
          "visible bug",
        );
      }
    });
    await act("ctrl-b-cycle", async (m) => {
      const sig = () =>
        chrome<string>(
          m,
          // The compact mode pref only matters while compact mode is on
          // (Ctrl+B leaves it on "full" when it turns compact mode off).
          `const p = Services.prefs;
           const on = p.getBoolPref("hune.compact.enabled", false);
           return [on, on ? p.getStringPref("hune.compact.mode", "") : "-",
             p.getStringPref("hune.topbar.mode", ""), document.documentElement.getAttribute("hune-compact") ?? ""].join("|");`,
        );
      const s0 = await sig();
      const g0 = await geometry(m);
      const seen = [s0];
      let back = false;
      for (let i = 1; i <= 6; i++) {
        await press(m, "ctrl+b");
        await sleep(900);
        await shot(m, shots, `ctrl-b-${i}`);
        const si = await sig();
        seen.push(si);
        if (si === s0) {
          back = true;
          break;
        }
      }
      metrics.menus.ctrlB = seen;
      if (seen.length === 2 && !back) {
        rec.add("keys", "Ctrl+B changes nothing", "visible bug", {
          error: seen.join("\n"),
        });
      }
      if (!back) {
        rec.add(
          "keys",
          "Ctrl+B pressed 6 times never comes back to the first state",
          "visible bug",
          {
            error: seen.join("\n"),
          },
        );
        await chrome(
          m,
          `Services.prefs.setBoolPref("hune.compact.enabled", false);`,
        );
      } else {
        await sleep(600);
        const diff = geometryDiff(g0, await geometry(m));
        if (diff.length) {
          rec.add(
            "roundtrip",
            "after a full Ctrl+B cycle the tabs or the page moved (RC6 B14)",
            "visible bug",
            {
              error: diff.join("\n"),
            },
          );
        }
      }
    });
    await act("spaces-keys", async (m) => {
      // Ctrl+Shift+Space opens the new space card; it must be filled and
      // confirmed (Escape cancels it).
      for (let i = 0; i < 2; i++) {
        const made = await chrome<boolean>(
          m,
          `document.getElementById("hune-key-space-new")?.doCommand?.();
           await new Promise((r) => setTimeout(r, 600));
           const card = document.querySelector("form.hsc-card");
           const input = card?.querySelector(".hsc-name");
           if (!input) return false;
           input.value = arguments[0];
           input.dispatchEvent(new Event("input", { bubbles: true }));
           card.querySelector(".hsc-ok").click();
           return true;`,
          [`Autotest ${i + 2}`],
        );
        await sleep(900);
        if (!made) {
          await press(m, "escape");
          rec.add(
            "keys",
            "Ctrl+Shift+Space does not open the new space card",
            "visible bug",
          );
          return;
        }
      }
      const names: string[] = [];
      for (let k = 1; k <= 9; k++) {
        await press(m, `ctrl+${k}`);
        await sleep(500);
        names.push(
          await chrome<string>(
            m,
            `return (document.querySelector("#hune-spaces .hune-spaces-name")?.textContent ?? "").trim();`,
          ),
        );
      }
      metrics.menus.spacesByKey = names.length;
      if (new Set(names).size < 2) {
        rec.add(
          "keys",
          "Ctrl+1..9 do not switch spaces (one name for every key)",
          "visible bug",
        );
      }
      await press(m, "ctrl+1");
    });
    await act("layout-menu-modes", async (m) => {
      const g0 = await geometry(m);
      // The New tab row opens the panel (layout) menu; the bottom of the
      // sidebar is the space bar, whose own menu has no layout entry (the
      // RC6 run read an empty list there).
      const popup = await contextMenu(m, "#vertical-tabs-newtab-button");
      if (!popup) {
        rec.add(
          "menus",
          "the layout menu does not open from the sidebar",
          "visible bug",
          { error: `clicks sent: ${lastContext.join(", ")}` },
        );
        return;
      }
      if (popup !== "hune-layout-menu") {
        rec.add(
          "menus",
          `a right click on the New tab row opens ${popup}, not the layout menu`,
          "visible bug",
        );
      }
      // Every choice, the "Layout" submenu's too. The top bar's are hidden
      // while the address is on top, yet they come after "In the sidebar" in
      // this order, so each one is tried with the address in the sidebar.
      const items = await chrome<
        { id: string; checked: boolean; type: string; sub: boolean }[]
      >(
        m,
        `const menu = document.getElementById("hune-layout-menu");
         if (!menu) return [];
         return [...menu.querySelectorAll("menuitem")]
           .filter((i) => i.id && (i.getAttribute("type") === "radio" || i.getAttribute("type") === "checkbox"))
           .map((i) => ({ id: i.id, checked: i.getAttribute("checked") === "true", type: i.getAttribute("type"),
             sub: i.parentElement !== menu }));`,
      );
      await chrome(m, CLOSE_POPUPS);
      if (items.length === 0) {
        rec.add(
          "menus",
          "the layout menu lists no layout choice",
          "visible bug",
        );
      }
      const initial = items.filter((i) => i.checked).map((i) => i.id);
      for (const it of items.filter((i) => i.id)) {
        await chrome(
          m,
          `document.getElementById(arguments[0])?.doCommand(); return true;`,
          [it.id],
        );
        await sleep(900);
        await shot(m, shots, `layout-${it.id}`);
        for (const issue of await chrome<string[]>(m, LAYOUT)) {
          rec.add("layout", `layout menu "${it.id}": ${issue}`, "visible bug", {
            action: it.id,
          });
        }
        if (it.type === "checkbox") {
          await chrome(
            m,
            `document.getElementById(arguments[0])?.doCommand(); return true;`,
            [it.id],
          );
          await sleep(500);
        }
      }
      for (const id of initial) {
        // The menu reads its state when it opens (popupshowing): a command
        // sent with the menu closed leaves every check mark where it was, so
        // read without that the first choices all looked still on and none
        // was put back (the RC6 run's four "roundtrip" findings).
        const checked = await chrome<boolean>(
          m,
          `document.getElementById("hune-layout-menu")?.dispatchEvent(new Event("popupshowing"));
           return document.getElementById(arguments[0])?.getAttribute("checked") === "true";`,
          [id],
        );
        if (!checked) {
          await chrome(
            m,
            `document.getElementById(arguments[0])?.doCommand(); return true;`,
            [id],
          );
          await sleep(700);
        }
      }
      await sleep(800);
      metrics.menus.layoutModes = items.map((i) =>
        i.sub ? `Layout > ${i.id}` : i.id
      );
      const diff = geometryDiff(g0, await geometry(m));
      if (diff.length) {
        rec.add(
          "roundtrip",
          "every layout mode tried, then the first ones back: the window is not the same",
          "visible bug",
          {
            error: diff.join("\n"),
          },
        );
      }
    }, { timeout: 180_000 });
    for (
      const [name, pref, on] of [
        ["sidebar-right", "sidebar.position_start", false],
        ["urlbar-in-sidebar", "hune.urlbar.position", "sidebar"],
        ["compact-on", "hune.compact.enabled", true],
      ] as const
    ) {
      await act(name, async (m) => {
        const g0 = await geometry(m);
        // Off means the pref as it was, not a fixed value: a mode left on
        // by an earlier step would otherwise read as a lost round trip.
        const was = await chrome<PrefValue>(m, PREF_SET, [pref, on]);
        await sleep(1200);
        await shot(m, shots, `${name}-on`);
        for (const issue of await chrome<string[]>(m, LAYOUT)) {
          rec.add("layout", `${name}: ${issue}`, "visible bug", {
            action: name,
          });
        }
        await chrome(m, PREF_RESTORE, [pref, was]);
        await sleep(1200);
        const diff = geometryDiff(g0, await geometry(m));
        if (diff.length) {
          rec.add(
            "roundtrip",
            `${name} on then off: the window is not the same`,
            "visible bug",
            {
              error: diff.join("\n"),
            },
          );
        }
      });
    }
    await act("resize-thresholds", async (m) => {
      const g0 = await geometry(m);
      const widths = o.quick
        ? [1440, 900, 640, 1440]
        : [1440, 1200, 1024, 900, 800, 700, 600, 800, 1024, 1200, 1440];
      for (const w of widths) {
        await m.setContext("chrome");
        await m.send("WebDriver:SetWindowRect", { width: w, height: 900 });
        await sleep(700);
        await shot(m, shots, `resize-${w}`);
        for (const issue of await chrome<string[]>(m, LAYOUT)) {
          rec.add("layout", `at ${w} px wide: ${issue}`, "visible bug", {
            action: `resize ${w}`,
          });
        }
      }
      await sleep(800);
      const diff = geometryDiff(g0, await geometry(m));
      if (diff.length) {
        rec.add(
          "roundtrip",
          "after narrowing the window and widening it back the layout is not the same (RC6 B15)",
          "visible bug",
          {
            error: diff.join("\n"),
          },
        );
      }
    }, { timeout: 180_000 });

    // ---- windows, split, sleep, zoom, bars
    await act("private-window", async (m) => {
      const r = await chrome<{ windows: number; privateOk: boolean }>(
        m,
        `const { PrivateBrowsingUtils } = ChromeUtils.importESModule("resource://gre/modules/PrivateBrowsingUtils.sys.mjs");
         const w = OpenBrowserWindow({ private: true });
         await new Promise((r) => w.addEventListener("load", r, { once: true }));
         await new Promise((r) => setTimeout(r, 2500));
         const out = { windows: [...Services.wm.getEnumerator("navigator:browser")].length,
           privateOk: PrivateBrowsingUtils.isWindowPrivate(w) };
         window.__qaPrivate = w;
         return out;`,
      );
      if (!r.privateOk) {
        rec.add(
          "windows",
          "the private window is not private",
          "blocks daily use",
        );
      }
      const n = await chrome<number>(
        m,
        `window.__qaPrivate.close(); await new Promise((r) => setTimeout(r, 1500));
         return [...Services.wm.getEnumerator("navigator:browser")].length;`,
      );
      if (n !== 1) {
        rec.add(
          "windows",
          "closing the private window leaves windows behind",
          "visible bug",
          { error: String(n) },
        );
      }
    });
    await act("split-view", async (m) => {
      const r = await chrome<{ n: number; widths: number[] }>(
        m,
        `const [base] = arguments;
         const a = gBrowser.addTrustedTab(base + "/s1"), b = gBrowser.addTrustedTab(base + "/s2");
         await new Promise((r) => setTimeout(r, 1500));
         const split = gBrowser.addTabSplitView([a, b]);
         // The split view is active only while one of its tabs is selected.
         gBrowser.selectedTab = a;
         await new Promise((r) => setTimeout(r, 1500));
         const n = (gBrowser.activeSplitView ?? a.splitview ?? split)?.tabs?.length ?? 0;
         const widths = [a, b].map((t) => Math.round(t.linkedBrowser.getBoundingClientRect().width));
         return { n, widths };`,
        [site.base],
      );
      await shot(m, shots, "split-view");
      if (r.n !== 2) {
        rec.add("split", "split view does not hold two tabs", "visible bug", {
          error: JSON.stringify(r),
        });
      } else if (r.widths.some((w) => w < 150)) {
        rec.add(
          "split",
          "a page of the split view is drawn too narrow",
          "visible bug",
          { error: JSON.stringify(r) },
        );
      }
      await chrome(m, "gBrowser.activeSplitView?.unsplitTabs(); return true;");
    });
    await act("tab-sleep-wake", async (m) => {
      const r = await chrome<Record<string, boolean>>(
        m,
        `const [base] = arguments;
         const t = gBrowser.addTrustedTab(base + "/sleepy", { inBackground: true });
         await new Promise((r) => setTimeout(r, 2000));
         gBrowser.discardBrowser(t);
         await new Promise((r) => setTimeout(r, 800));
         const asleep = !t.linkedPanel || t.hasAttribute("pending") || t.hasAttribute("discarded");
         gBrowser.selectedTab = t;
         let awake = false;
         for (let i = 0; i < 40 && !awake; i++) {
           await new Promise((r) => setTimeout(r, 250));
           awake = !!t.linkedPanel && !t.hasAttribute("pending") && t.linkedBrowser.contentTitle === "Page sleepy";
         }
         return { asleep, awake };`,
        [site.base],
      );
      if (!r.asleep) {
        rec.add(
          "sleep",
          "a background tab does not go to sleep when asked",
          "visible bug",
        );
      }
      if (!r.awake) {
        rec.add(
          "sleep",
          "a sleeping tab does not wake with its page when selected",
          "blocks daily use",
        );
      }
    });
    await act("zoom-wheel", async (m) => {
      await openTab(m, `${site.base}/article`);
      await sleep(1200);
      const r = await chrome<Record<string, unknown>>(
        m,
        `const b = gBrowser.selectedBrowser, rect = b.getBoundingClientRect();
         const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
         for (let i = 0; i < 5; i++) {
           window.windowUtils.sendWheelEvent(x, y, 0, -3, 0, WheelEvent.DOM_DELTA_LINE, 0x02, 0, -3, 0);
           await new Promise((r) => setTimeout(r, 120));
         }
         await new Promise((r) => setTimeout(r, 1200));
         const zoom = ZoomManager.getZoomForBrowser(b);
         const pill = [...document.querySelectorAll("#hune-zoom-level, [id*=zoom]")].some((e) => e.getBoundingClientRect().width > 0 && !e.hidden);
         return { zoom, pill };`,
      );
      const scale = await (async () => {
        await m.setContext("content");
        return await exec(
          m,
          "return window.visualViewport ? window.visualViewport.scale : 1;",
        );
      })();
      await shot(m, shots, "zoom-in");
      const zoomed = Number(r.zoom) !== 1 || Number(scale) > 1.01;
      metrics.menus.zoom = { ...r, scale };
      if (!zoomed) {
        rec.add("zoom", "Ctrl+wheel does not zoom the page", "visible bug", {
          error: JSON.stringify(r),
        });
      }
      if (zoomed && !r.pill) {
        rec.add(
          "zoom",
          "no zoom indicator while the page is zoomed",
          "cosmetic",
        );
      }
      await press(m, "ctrl+0");
      await sleep(900);
      const back = await chrome<number>(
        m,
        "return ZoomManager.getZoomForBrowser(gBrowser.selectedBrowser);",
      );
      await m.setContext("content");
      const scaleBack = await exec(
        m,
        "return window.visualViewport ? window.visualViewport.scale : 1;",
      );
      if (
        Math.abs(back - 1) > 0.001 || Math.abs(Number(scaleBack) - 1) > 0.01
      ) {
        rec.add(
          "zoom",
          "Ctrl+0 does not bring the page back to 100 %",
          "visible bug",
          {
            error: JSON.stringify({ back, scaleBack }),
          },
        );
      }
    });
    await act("find-bar", async (m) => {
      await press(m, "ctrl+f");
      await sleep(800);
      const open = await chrome<boolean>(
        m,
        "const f = gBrowser.getCachedFindBar(); return !!f && !f.hidden;",
      );
      await shot(m, shots, "find-bar");
      await chrome(
        m,
        "const f = gBrowser.getCachedFindBar(); if (f) { f._findField.value = 'dunes'; f.onFindAgainCommand(false); } return true;",
      );
      await sleep(500);
      await chrome(m, "gBrowser.getCachedFindBar()?.close(); return true;");
      await sleep(500);
      const closed = await chrome<boolean>(
        m,
        "const f = gBrowser.getCachedFindBar(); return !f || f.hidden;",
      );
      if (!open) {
        rec.add("bars", "Ctrl+F does not open the find bar", "visible bug");
      }
      if (!closed) {
        rec.add("bars", "the find bar does not close", "visible bug");
      }
    });
    await act("downloads-panel", async (m) => {
      await chrome(m, "DownloadsPanel.showPanel(); return true;");
      await sleep(1200);
      const state = await chrome<string>(
        m,
        "return DownloadsPanel.panel?.state ?? 'none';",
      );
      await shot(m, shots, "downloads");
      await chrome(m, "DownloadsPanel.hidePanel(); return true;");
      if (state !== "open") {
        rec.add("bars", "the downloads panel does not open", "visible bug", {
          error: state,
        });
      }
    });
    for (const view of ["viewHistorySidebar", "viewBookmarksSidebar"]) {
      await act(`sidebar-${view}`, async (m) => {
        const r = await chrome<string>(
          m,
          `Services.prefs.setBoolPref("hune.sidebar.upstreamPanels", true);
           try { await SidebarController.show(arguments[0]); } catch (e) { return "error " + e; }
           await new Promise((r) => setTimeout(r, 1200));
           return SidebarController.isOpen ? SidebarController.currentID : "closed";`,
          [view],
        );
        await shot(m, shots, view);
        await chrome(
          m,
          `SidebarController.hide(); Services.prefs.clearUserPref("hune.sidebar.upstreamPanels"); return true;`,
        );
        if (r !== view) {
          rec.add("bars", `the ${view} panel does not open`, "visible bug", {
            error: r,
          });
        }
      });
    }
    if (!o.quick) {
      await act("devtools", async (m) => {
        await openTab(m, `${site.base}/article`);
        await sleep(800);
        const r = await chrome<Record<string, unknown>>(
          m,
          `const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
           const { gDevTools } = require("devtools/client/framework/devtools");
           const tab = gBrowser.selectedTab;
           const box = await gDevTools.showToolboxForTab(tab);
           await new Promise((r) => setTimeout(r, 1500));
           const opened = !!box;
           await gDevTools.closeToolboxForTab(tab);
           await new Promise((r) => setTimeout(r, 800));
           return { opened };`,
        );
        if (!r.opened) {
          rec.add("devtools", "DevTools do not open", "visible bug");
        }
      }, { timeout: 120_000 });
      await act("devtools-responsive", async (m) => {
        const r = await chrome<Record<string, unknown>>(
          m,
          `const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
           const RDM = require("devtools/client/responsive/manager");
           const tab = gBrowser.selectedTab;
           const notes = () => {
             const box = gBrowser.readNotificationBox?.(tab.linkedBrowser) ?? gBrowser.getNotificationBox(tab.linkedBrowser);
             return box?.allNotifications?.length ?? 0;
           };
           const before = notes();
           await RDM.toggle(window, tab, { trigger: "menu" });
           await new Promise((r) => setTimeout(r, 2500));
           const active = RDM.isActiveForTab(tab);
           await RDM.toggle(window, tab, { trigger: "menu" });
           await new Promise((r) => setTimeout(r, 1500));
           const banners = [...document.querySelectorAll("#tabbrowser-tabbox notification-message, #tabbrowser-tabbox .notificationbox-stack > *")]
             .filter((e) => e.getBoundingClientRect().height > 0).length;
           return { active, closed: !RDM.isActiveForTab(tab), before, after: notes(), banners,
             page: Math.round(gBrowser.selectedBrowser.getBoundingClientRect().height) };`,
        );
        await shot(m, shots, "responsive-closed");
        metrics.menus.responsive = r;
        if (!r.active) {
          rec.add(
            "devtools",
            "responsive design mode does not open",
            "visible bug",
          );
        }
        if (!r.closed) {
          rec.add(
            "devtools",
            "responsive design mode does not close",
            "visible bug",
          );
        }
        if (Number(r.after) > Number(r.before) || Number(r.banners) > 0) {
          rec.add(
            "devtools",
            "closing responsive design mode leaves a banner over the page (RC6 E3)",
            "visible bug",
            {
              error: JSON.stringify(r),
            },
          );
        }
      }, { timeout: 120_000 });
    }
    await act("tabs-30", async (m) => {
      const r = await chrome<{ n: number }>(
        m,
        `const [base] = arguments;
         for (let i = 0; i < 30; i++) gBrowser.addTrustedTab(base + "/t" + i, { inBackground: true });
         await new Promise((r) => setTimeout(r, 6000));
         return { n: gBrowser.tabs.length };`,
        [site.base],
      );
      const mem = await memory(m);
      metrics.menus.tabs30 = { ...r, ...mem };
      await shot(m, shots, "tabs-30");
    }, { timeout: 120_000 });
    await act("reset-2", reset);

    // ---- pages
    const pages = pageList(`${site.base}/doc.pdf`);
    for (const p of pages) {
      await act(`page-${p.name}`, async (m) => {
        const ok = await page(m, p.url, p.ready);
        if (!ok) {
          rec.add("pages", `${p.url} is not ready after 30 s`, "visible bug", {
            action: p.url,
          });
        }
      });
    }
    await act("page-translations", async (m) => {
      // Marionette turns translations off on the default branch; the value
      // the build shipped is put back, never forced (RC6 E2).
      const state = await chrome<Record<string, unknown>>(
        m,
        TRANSLATIONS_AS_SHIPPED,
      );
      for (const what of translationsOff(state)) {
        rec.add("pages", `translations: ${what}`, "visible bug", {
          error: JSON.stringify(state),
        });
      }
      const ok = await page(m, "about:translations");
      const title = await chrome<string>(
        m,
        "return gBrowser.selectedTab.label;",
      );
      if (!ok) {
        rec.add("pages", "about:translations does not load", "visible bug");
      }
      if (OTHER_BRAND.test(title) || /about:translations/.test(title)) {
        rec.add(
          "pages",
          `the translations tab is titled "${title}" (RC6 E2)`,
          "cosmetic",
        );
      }
    });
    await act("page-neterror", async (m) => {
      await openTab(m, "http://127.0.0.1:9/");
      await sleep(2500);
      await m.setContext("content");
      const uri = String(await exec(m, "return document.documentURI;"));
      if (!/^about:neterror/.test(uri)) {
        rec.add(
          "pages",
          "a refused port does not show the error page",
          "visible bug",
          { error: uri.slice(0, 80) },
        );
      }
    });
    await act("page-filenotfound", async (m) => {
      await openTab(m, "file:///C:/hune-autotest-missing-file.html");
      await sleep(2000);
    });
    // RC6 G3: judged by the document that loaded, not by the bar's text (a
    // search for "hune://x" kept the text in the bar and passed). Each way
    // the bar can go: handleCommand() (Enter, Paste and go), a click on the
    // list's first row, and a load from outside the bar (command line).
    await act("routes-typed", async (m) => {
      const bad: string[] = [];
      const ways: Record<string, string> = {
        command:
          `gURLBar.focus(); gURLBar.value = arguments[0]; gURLBar.handleCommand();`,
        row: `gURLBar.focus(); gURLBar.search(arguments[0]);
          for (let i = 0; i < 30 && !gURLBar.view.getResultAtIndex(0); i++) await new Promise((r) => setTimeout(r, 100));
          const result = gURLBar.view.getResultAtIndex(0);
          if (!result) return "no row";
          gURLBar.pickResult({ result, event: new MouseEvent("click", { button: 0 }) });`,
        load:
          `gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      };
      const cases: [string, string][] = [
        ["hune://settings", "command"],
        ["hune://history", "row"],
        ["hune://bookmarks", "load"],
        ["hune://extensions", "row"],
      ];
      for (const [url, way] of cases) {
        const target = huneToAbout(url)!;
        const note = await chrome<string | undefined>(
          m,
          `return (async () => { ${ways[way]} })();`,
          [url],
        );
        await sleep(1800);
        const got = await chrome<{ spec: string; shown: string }>(
          m,
          `return { spec: gBrowser.currentURI.spec, shown: gURLBar.value };`,
        );
        if (
          !got.spec.split("#")[0].startsWith(target.split("#")[0]) ||
          got.shown !== url
        ) {
          bad.push(
            `${url} (${way}${
              note ? `, ${note}` : ""
            }) -> ${got.spec} / ${got.shown}`,
          );
        }
      }
      if (bad.length) {
        rec.add(
          "pages",
          "a hune:// address does not open its page from every way in",
          "visible bug",
          {
            error: bad.join("\n"),
          },
        );
      }
    });

    // Settings: every section, every safe control switched and put back.
    let sections: string[] = [];
    await act("settings", async (m) => {
      await page(
        m,
        "about:settings",
        "return document.querySelectorAll('#sections section').length > 0;",
      );
      await m.setContext("content");
      sections = await exec(
        m,
        "return [...document.querySelectorAll('#sections section')].map((s) => s.id).filter(Boolean);",
      );
      metrics.settings.sections = sections;
    });
    for (const id of sections) {
      await act(`settings-${id}`, async (m) => {
        await m.setContext("content");
        await exec(
          m,
          "location.hash = arguments[0]; document.getElementById(arguments[0])?.scrollIntoView(); return true;",
          [id],
        );
        await sleep(700);
        await shot(m, shots, `settings-${id}`);
        if (o.quick) return;
        // The capture leaves the chrome context: the controls are the page's.
        await m.setContext("content");
        const res = await exec(m, TOGGLE, [
          `[id="${id}"]`,
          SAFE_DANGER,
          60,
        ]) as {
          name: string;
          kind: string;
          changed?: boolean;
          restored?: boolean;
          error?: string;
        }[];
        try {
          await m.send("WebDriver:DismissAlert");
          rec.add(
            "settings",
            `a control of Settings > ${id} opened a dialog`,
            "cosmetic",
          );
        } catch { /* no dialog: the usual case */ }
        metrics.settings[id] = {
          controls: res.length,
          skipped: res.filter((r) => r.kind === "skipped").length,
        };
        for (const r of res) {
          if (r.kind === "error") {
            rec.add(
              "settings",
              `Settings > ${id}: "${r.name}" throws when used`,
              "visible bug",
              { error: r.error },
            );
          } else if (r.restored === false) {
            rec.add(
              "settings",
              `Settings > ${id}: "${r.name}" does not go back to its value`,
              "visible bug",
            );
          } else if (r.changed === false && r.kind !== "radio") {
            rec.add(
              "settings",
              `Settings > ${id}: "${r.name}" does not change when clicked`,
              "visible bug",
            );
          }
        }
      }, { timeout: 240_000 });
    }

    await act("newtab-customise", async (m) => {
      await page(m, "about:newtab");
      await sleep(800);
      await m.setContext("content");
      const opened = await exec(
        m,
        `const b = [...document.querySelectorAll("button, [role=button]")].find((e) => /custom|personnal|edit|réglages|settings/i.test(e.textContent + (e.getAttribute("aria-label") ?? "")));
         b?.click(); return !!b;`,
      );
      await sleep(700);
      await shot(m, shots, "newtab-customise");
      if (!opened) {
        rec.add(
          "pages",
          "the new tab page has no customise button",
          "cosmetic",
        );
        return;
      }
      await m.setContext("content");
      const res = await exec(m, TOGGLE, ["body", SAFE_DANGER, 20]) as {
        restored?: boolean;
        name: string;
      }[];
      for (const r of res.filter((r) => r.restored === false)) {
        rec.add(
          "pages",
          `new tab: "${r.name}" does not go back to its value`,
          "visible bug",
        );
      }
    });
    await act("welcome-steps", async (m) => {
      await page(
        m,
        "about:welcome",
        "return !!document.querySelector('.step');",
      );
      await m.setContext("content");
      const steps: string[] = await exec(
        m,
        "return [...document.querySelectorAll('.step')].map((s) => s.dataset.step).filter(Boolean);",
      );
      metrics.menus.welcomeSteps = steps;
      for (const st of steps) {
        await openTab(m, `about:welcome?step=${st}`);
        await sleep(1200);
        await shot(m, shots, `welcome-${st}`);
        await m.setContext("content");
        const fit = await exec(
          m,
          `const s = document.querySelector(".step:not([hidden])"); const c = s?.querySelector(".content") ?? s;
           return c ? { fits: c.scrollHeight <= c.clientHeight + 1, step: s?.dataset.step } : null;`,
        );
        if (fit && !fit.fits) {
          rec.add(
            "pages",
            `the welcome step "${st}" scrolls at 1440x900`,
            "visible bug",
          );
        }
      }
    }, { timeout: 180_000 });
    await act("reset-3", reset);
  } finally {
    await close(s);
    await site.close();
    save();
  }
}

if (import.meta.main) await runPhase("explore", explore);
