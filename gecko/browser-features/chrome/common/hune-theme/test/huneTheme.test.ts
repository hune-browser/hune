// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import { parseShortcuts, SPACE_KEYS } from "../shortcuts.ts";
import {
  compactChoice,
  compactPrefs,
  dayGroups,
  earlierSleepers,
  isCompactShortcut,
  isPaletteShortcut,
  nextMode,
  parseAnimationMs,
  parseCompactMode,
  parseMode,
  parseTopbarMode,
  parseUrlbarPosition,
  reducesTransparency,
  resolveTheme,
  sidebarHead,
  SPACE_NUMBER_KEYS,
  spaceIndexForKey,
  spaceShortcut,
  TAB_MENU_GROUPS,
  TAB_SEPARATOR_PREFIX,
  tabMenuOrder,
} from "../controller.ts";
import { pickLang, tr, trCount } from "../locale.ts";
import {
  addressParts,
  domainOf,
  inlineSpan,
  opensLayoutMenu,
  parseUrlbarAlign,
  parseUrlbarWidth,
  placeUrlbar,
  sidebarButtonOf,
} from "../topbar.ts";
import {
  TOAST_ACTION_MS,
  TOAST_BRIEF_MS,
  TOAST_GAP,
  TOAST_MS,
  toastDuration,
  toastPlacement,
} from "../toast.ts";
import { sleepingTitle } from "../sleeping-titles.ts";
import { releaseClosingTab } from "../closing-tabs.ts";
import { faviconBox } from "../favicon.ts";
import {
  EXIT_WAIT_MS,
  inFullScreen,
  inPageFullScreen,
  leaveFullScreen,
  paletteKey,
} from "../fullscreen.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

function testParseMode(): void {
  assertEquals(parseMode("day"), "day", "day stays day");
  assertEquals(parseMode("night"), "night", "night stays night");
  assertEquals(parseMode("system"), "system", "system stays system");
  assertEquals(parseMode("purple"), "system", "unknown falls back");
  assertEquals(parseMode(undefined), "system", "missing falls back");
}

function testResolveTheme(): void {
  assertEquals(resolveTheme("system", true), "night", "dark system");
  assertEquals(resolveTheme("system", false), "day", "light system");
  assertEquals(resolveTheme("day", true), "day", "manual day wins");
  assertEquals(resolveTheme("night", false), "night", "manual night wins");
}

function testNextMode(): void {
  assertEquals(nextMode("system"), "day", "system -> day");
  assertEquals(nextMode("day"), "night", "day -> night");
  assertEquals(nextMode("night"), "system", "night -> system");
}

function testCompactShortcut(): void {
  const key = (k: string, ctrl: boolean, shift: boolean, alt = false) => ({
    key: k,
    ctrlKey: ctrl,
    metaKey: false,
    shiftKey: shift,
    altKey: alt,
  });
  assertEquals(isCompactShortcut(key("b", true, false)), true, "Ctrl+B");
  assertEquals(isCompactShortcut(key("B", true, true)), false, "Ctrl+Shift+B");
  assertEquals(isCompactShortcut(key("b", true, false, true)), false, "+Alt");
  assertEquals(isCompactShortcut(key("b", false, false)), false, "B alone");
  assertEquals(isCompactShortcut(key("s", true, false)), false, "Ctrl+S");
  assertEquals(parseCompactMode("top"), "top", "top");
  assertEquals(parseCompactMode("left"), "left", "left");
  assertEquals(parseCompactMode("other"), "full", "unknown is full");
  assertEquals(isPaletteShortcut(key("k", true, false)), true, "Ctrl+K");
  assertEquals(isPaletteShortcut(key("K", true, true)), false, "Ctrl+Shift+K");
}

function testDayGroups(): void {
  const now = new Date(2026, 11, 2, 21, 0).getTime();
  const today = new Date(2026, 11, 2, 9, 0).getTime();
  const yesterday = new Date(2026, 11, 1, 23, 0).getTime();
  assertEquals(
    dayGroups([today, today, yesterday, yesterday], now).join(","),
    "Today,,Earlier,",
    "one heading per group",
  );
  assertEquals(
    dayGroups([yesterday, today], now).join(","),
    "Earlier,Today",
    "older tab first",
  );
  assertEquals(dayGroups([], now).length, 0, "no tabs");
}

function testLocale(): void {
  assertEquals(pickLang("fr"), "fr", "French menus");
  assertEquals(pickLang("de"), "de", "German menus");
  assertEquals(pickLang("pt-BR"), "pt", "region dropped");
  assertEquals(pickLang("zh-CN"), "zh", "Chinese");
  assertEquals(pickLang("en-US"), "en", "English menus");
  assertEquals(pickLang("sv-SE"), "en", "English otherwise");
  assertEquals(pickLang(undefined), "en", "nothing known");
  assertEquals(tr("Today", "ar"), "اليوم", "Arabic");
  assertEquals(tr("Today", "fr"), "Aujourd'hui", "translated");
  assertEquals(tr("Today", "en"), "Today", "English kept");
  assertEquals(tr("Unknown words", "fr"), "Unknown words", "falls back");
}

function testUrlbarStaysInCard(): void {
  // Sidebar on the right: card 8-1181 in a 1440 bar, the bar's items packed
  // against the right edge (the last one ends at 1308).
  const squeezed = placeUrlbar({ left: 8, right: 1181 }, 1308, 1440);
  assertEquals(squeezed.left <= 1181, true, "the field starts in the card");
  assertEquals(squeezed.left, 1181, "clamped to the card's end");
  assertEquals(squeezed.width, 0, "no room, no width");
}

function testUrlbarAlignAndWidth(): void {
  const card = { left: 260, right: 1600 };
  const left = placeUrlbar(card, 100, 1500, 720, 8, "left");
  assertEquals(left.left, 260, "CA-01 : left starts with the page");
  const centre = placeUrlbar(card, 100, 1500, 720, 8, "center");
  assertEquals(centre.left, 260 + (1492 - 260 - 720) / 2, "CA-01 : centre");
  const right = placeUrlbar(card, 100, 1500, 720, 8, "right");
  assertEquals(
    right.left + right.width,
    1492,
    "CA-01 : right ends at the buttons",
  );
  assertEquals(
    placeUrlbar(card, 100, 1500, 900).width,
    900,
    "CA-01 : width pref",
  );
  const tight = placeUrlbar(
    { left: 260, right: 700 },
    100,
    900,
    720,
    8,
    "right",
  );
  // RC12: 440 px of room, the field takes its 360 px minimum, shifted right.
  assertEquals(tight.left, 340, "CA-01 : narrow room, field at its minimum");
  assertEquals(parseUrlbarAlign("center"), "center", "CA-01 : align center");
  assertEquals(parseUrlbarAlign("x"), "left", "CA-01 : align default");
  assertEquals(parseUrlbarWidth(100), 360, "CA-01 : width floor");
  assertEquals(parseUrlbarWidth(5000), 1200, "CA-01 : width ceiling");
  assertEquals(parseUrlbarWidth("a"), 1080, "CA-01, RC11 B7 : width default");
  assertEquals(
    domainOf("https://www.example.org/a/b?c=1"),
    "example.org",
    "CA-01 : domain only",
  );
  assertEquals(domainOf("about:newtab"), "", "CA-01 : no domain on about:");
  assertEquals(
    JSON.stringify(
      addressParts("https://www.google.com/search?q=dunes&zx=1#top"),
    ),
    JSON.stringify({ scheme: "", host: "google.com", path: "/search" }),
    "no https, no www, no query",
  );
  assertEquals(
    JSON.stringify(addressParts("https://example.org/")),
    JSON.stringify({ scheme: "", host: "example.org", path: "" }),
    "no path at the root",
  );
  assertEquals(
    addressParts("https://example.org/a/b/")?.path,
    "/a/b",
    "UX 02-1 : no trailing slash",
  );
  assertEquals(
    addressParts("http://example.org/x")?.scheme,
    "http://",
    "an unencrypted page keeps its scheme",
  );
  assertEquals(
    addressParts("https://example.org/caf%C3%A9")?.path,
    "/café",
    "a path is shown decoded",
  );
  assertEquals(
    addressParts("http://127.0.0.1:47813/")?.host,
    "127.0.0.1:47813",
    "the port stays: it tells two local servers apart",
  );
  assertEquals(addressParts("about:newtab"), null, "nothing on about:");
}

function testPlaceUrlbar(): void {
  // Wide window: on the card's left edge, 1080 wide (RC11, B7).
  const wide = placeUrlbar({ left: 260, right: 2000 }, 100, 1900);
  assertEquals(wide.width, 1080, "full width");
  // RC12: a smaller window gives the field 80 % of the room, not all of it.
  const medium = placeUrlbar({ left: 260, right: 1600 }, 100, 1500);
  assertEquals(medium.width, 986, "medium window: 80 % of the room");
  assertEquals(wide.left, 260, "starts with the page");
  // Narrow window: never left of the card, never into the right buttons.
  const narrow = placeUrlbar({ left: 260, right: 1000 }, 100, 900);
  assertEquals(narrow.left, 260, "starts at the card");
  assertEquals(narrow.width, 506, "80 % of the room, before the buttons");
  // Left buttons over the card (sidebar hidden): after them.
  const hidden = placeUrlbar({ left: 8, right: 900 }, 90, 800);
  assertEquals(hidden.left, 98, "after the left buttons");
  // No room at all.
  assertEquals(placeUrlbar({ left: 0, right: 10 }, 50, 40).width, 0, "none");
}

function testEarlierSleepers(): void {
  const now = new Date(2026, 11, 3, 15).getTime();
  const old = new Date(2026, 11, 1, 9).getTime();
  const t = (
    time: number,
    asleep: boolean,
    inFolder = false,
    selected = false,
  ) => ({ time, asleep, inFolder, selected });
  assertEquals(
    earlierSleepers(
      [
        t(now, true),
        t(old, true),
        t(old, false),
        t(old, true, true),
        t(old, true, false, true),
      ],
      now,
    ).join(","),
    "false,true,false,false,false",
    "only old sleeping tabs outside folders fold",
  );
}

function testTrCount(): void {
  assertEquals(trCount(1, "{n} tab", "{n} tabs", "en"), "1 tab", "en one");
  assertEquals(trCount(3, "{n} tab", "{n} tabs", "en"), "3 tabs", "en other");
  assertEquals(trCount(3, "{n} tab", "{n} tabs", "ru"), "3 вкладки", "ru few");
  assertEquals(trCount(5, "{n} tab", "{n} tabs", "ru"), "5 вкладок", "ru many");
  assertEquals(
    trCount(21, "{n} tab", "{n} tabs", "ru"),
    "21 вкладка",
    "ru one",
  );
  assertEquals(trCount(2, "{n} tab", "{n} tabs", "ar"), "لسانان", "ar two");
}

function testReleaseClosingTab(): void {
  const set: string[] = [];
  const part = (name: string) => ({
    style: {
      setProperty: (k: string, v: string, p: string) =>
        set.push(`${name} ${k}:${v} ${p}`),
    },
  });
  const cancelled: string[] = [];
  const tab = {
    flushed: 0,
    querySelectorAll: () => [part("background"), part("close")],
    getBoundingClientRect() {
      this.flushed++;
    },
    getAnimations: () => [
      { effect: { target: "background" }, cancel: () => cancelled.push("bg") },
      { effect: { target: tab }, cancel: () => cancelled.push("own") },
    ],
  };
  releaseClosingTab(tab);
  assertEquals(
    set.join(" | "),
    "background transition:none important | close transition:none important",
    "every part loses its transitions",
  );
  assertEquals(tab.flushed, 1, "one style flush before the removal");
  assertEquals(
    cancelled.join(","),
    "bg",
    "the parts' animations go, the tab's stay",
  );
}

function testSleepingTitle(): void {
  const fr = { "History": "Historique", "New tab": "Nouvel onglet" };
  assertEquals(
    sleepingTitle("about:history", fr),
    "Historique",
    "about:history",
  );
  assertEquals(
    sleepingTitle("about:newtab#top", fr),
    "Nouvel onglet",
    "about:newtab#top",
  );
  assertEquals(
    sleepingTitle("about:settings?pane=look", fr),
    "Settings",
    "about:settings?pane=look",
  );
  assertEquals(sleepingTitle("about:history", {}), "History", "about:history");
  assertEquals(
    sleepingTitle("https://example.org/", fr),
    null,
    "https://example.org/",
  );
  assertEquals(
    sleepingTitle("about:preferences", fr),
    null,
    "about:preferences",
  );
}

function testParseShortcuts(): void {
  const p = (v: unknown) => JSON.stringify(parseShortcuts(JSON.stringify(v)));
  assertEquals(p({}), "{}", "empty");
  assertEquals(parseShortcuts("not json") && "{}", "{}", "bad json");
  assertEquals(
    p({ palette: { key: "J", modifiers: "accel,shift" } }),
    '{"palette":{"key":"J","modifiers":"accel,shift"}}',
    "a changed shortcut",
  );
  assertEquals(p({ compact: "off" }), '{"compact":"off"}', "turned off");
  assertEquals(
    p({ history: { keycode: "VK_F6", modifiers: "" } }),
    '{"history":{"keycode":"VK_F6","modifiers":""}}',
    "a function key alone",
  );
  assertEquals(
    p({ palette: { key: "J", modifiers: "" } }),
    "{}",
    "no modifier",
  );
  assertEquals(
    p({ palette: { key: "J", modifiers: "shift" } }),
    "{}",
    "Shift alone types a capital",
  );
  assertEquals(
    p({ palette: { key: "JJ", modifiers: "accel" } }),
    "{}",
    "two keys",
  );
  assertEquals(
    p({ palette: { key: "J", modifiers: "accel,hyper" } }),
    "{}",
    "unknown modifier",
  );
  assertEquals(
    p({ downloads: { key: "J", modifiers: "accel" } }),
    "{}",
    "not one of Hune's",
  );
}

function testAnimationAndSpaceKeys(): void {
  assertEquals(parseAnimationMs(undefined), 240, "default");
  assertEquals(parseAnimationMs(0), 0, "off");
  assertEquals(parseAnimationMs(160), 160, "fast");
  assertEquals(parseAnimationMs(240), 240, "default step");
  assertEquals(parseAnimationMs(320), 320, "soft");
  assertEquals(parseAnimationMs(220), 240, "old default: nearest step");
  assertEquals(parseAnimationMs(200), 160, "a tie takes the shorter");
  assertEquals(parseAnimationMs(99999), 320, "capped at the softest");
  assertEquals(parseAnimationMs(-5), 0, "never negative");
  assertEquals(parseAnimationMs("fast"), 240, "not a number");
  const ids = SPACE_KEYS.map((k) => k.id).join();
  assertEquals(
    ids,
    "hune-key-space-next,hune-key-space-prev,hune-key-space-new",
    "space keys",
  );
  assertEquals(SPACE_KEYS[2].key, " ", "Ctrl+Shift+Space");
  assertEquals(SPACE_KEYS[2].modifiers, "accel,shift", "new space");
  assertEquals(SPACE_KEYS[0].modifiers, "accel,alt", "Ctrl+Alt+arrows");
}

function testReduceTransparency(): void {
  assertEquals(reducesTransparency("on", false), true, "on");
  assertEquals(reducesTransparency("off", true), false, "off wins");
  assertEquals(reducesTransparency("auto", true), true, "auto: system");
  assertEquals(reducesTransparency("auto", false), false, "auto: full");
  assertEquals(reducesTransparency("x", true), true, "unknown is auto");
}

function testLayoutMenuChoices(): void {
  assertEquals(compactChoice(false, "full"), "off", "off whatever the mode");
  assertEquals(compactChoice(true, "left"), "sidebar", "sidebar only");
  assertEquals(compactChoice(true, "full"), "all", "top bar too");
  assertEquals(compactChoice(true, "top"), "all", "old top-only mode");
  assertEquals(
    JSON.stringify(compactPrefs("sidebar", "full")),
    '{"enabled":true,"mode":"left","iconsOnly":null}',
    "hide the sidebar",
  );
  assertEquals(
    JSON.stringify(compactPrefs("all", "left")),
    '{"enabled":true,"mode":"full","iconsOnly":null}',
    "hide the top bar too",
  );
  assertEquals(
    JSON.stringify(compactPrefs("off", "full")),
    '{"enabled":false,"mode":"full","iconsOnly":false}',
    "off keeps the mode for Ctrl+B",
  );
  assertEquals(
    JSON.stringify(compactPrefs("icons", "left")),
    '{"enabled":false,"mode":"left","iconsOnly":true}',
    "icons only: the sidebar stays, narrow",
  );
  assertEquals(compactChoice(false, "left", true), "icons", "icons only");
  assertEquals(compactChoice(true, "left", true), "sidebar", "compact wins");
  assertEquals(parseUrlbarPosition("sidebar"), "sidebar", "address side");
  assertEquals(parseUrlbarPosition("bottom"), "top", "unknown: on top");
  assertEquals(parseTopbarMode("reduced"), "reduced", "reduced");
  assertEquals(parseTopbarMode("hidden"), "normal", "gone: migrated before");
  assertEquals(parseTopbarMode("slim"), "normal", "unknown: normal");
}

function testSidebarHead(): void {
  for (const shape of ["full", "icons", "hidden"] as const) {
    assertEquals(
      JSON.stringify(sidebarHead("top", shape)),
      '{"buttons":[],"urlbar":false,"search":null,"marks":false}',
      `address on top, sidebar ${shape}: nothing moves`,
    );
  }
  assertEquals(
    JSON.stringify(sidebarHead("sidebar", "full")),
    '{"buttons":[],"urlbar":true,"search":null,"marks":true}',
    "full sidebar: the field heads it, the bookmarks rise into the top row",
  );
  assertEquals(
    JSON.stringify(sidebarHead("sidebar", "icons")),
    '{"buttons":["hune-sidebar-search"],"urlbar":true,"search":"column","marks":true}',
    "icons only: search first in the column, the field away",
  );
  assertEquals(
    JSON.stringify(sidebarHead("sidebar", "hidden")),
    '{"buttons":[],"urlbar":true,"search":"bar","marks":true}',
    "sidebar hidden by compact: search in the top bar after the navigation",
  );
}

function testSpaceKeys(): void {
  assertEquals(spaceIndexForKey("key_selectTab1", 3), 0, "Ctrl+1: first");
  assertEquals(spaceIndexForKey("key_selectTab3", 3), 2, "Ctrl+3: third");
  assertEquals(spaceIndexForKey("key_selectTab4", 3), -1, "no 4th space");
  assertEquals(spaceIndexForKey("key_selectLastTab", 9), 8, "Ctrl+9: ninth");
  assertEquals(spaceIndexForKey("key_selectTab1", 1), -1, "one space: a tab");
  assertEquals(spaceIndexForKey("key_search", 4), -1, "not a digit key");
  assertEquals(Object.keys(SPACE_NUMBER_KEYS).length, 9, "nine keys");
  assertEquals(spaceShortcut(0), "Ctrl+1", "shown on the first dot");
  assertEquals(spaceShortcut(8), "Ctrl+9", "ninth");
  assertEquals(spaceShortcut(9), "", "no key past nine");
  assertEquals(spaceShortcut(1, true), "⌘2", "macOS");
}

function testSidebarButtonMenu(): void {
  const inside = {
    closest: (sel: string) => sel === "#sidebar-button" ? {} : null,
  };
  const outside = { closest: () => null };
  assertEquals(sidebarButtonOf(null), null, "#104 : no target");
  assertEquals(sidebarButtonOf(outside), null, "#104 : another button");
  assertEquals(
    sidebarButtonOf(inside) !== null,
    true,
    "#104 : the sidebar button opens the layout menu",
  );
}

function testTabMenuOrder(): void {
  const all = TAB_MENU_GROUPS.flat();
  const order = tabMenuOrder(all);
  const sep = (id: string) => id.startsWith(TAB_SEPARATOR_PREFIX);
  assertEquals(
    order.filter(sep).length,
    3,
    "#104 : four groups, three lines between them",
  );
  assertEquals(
    order.filter((id) => !sep(id)).join(),
    all.join(),
    "#104 : the groups' order",
  );
  assertEquals(
    tabMenuOrder([
      "context_closeTab",
      "context_reloadTab",
      "context_bookmarkTab",
    ])
      .join(),
    ["context_reloadTab", TAB_SEPARATOR_PREFIX + "3", "context_closeTab"]
      .join(),
    "#104 : a group with nothing in it leaves no line, unnamed entries stay out",
  );
  assertEquals(tabMenuOrder([]).length, 0, "#104 : an empty menu");
  assertEquals(
    new Set(all).size,
    all.length,
    "#104 : an entry is in one place only",
  );
}

function testLayoutMenuTarget(): void {
  const el = (hits: string[]) => ({
    closest: (sel: string) =>
      hits.some((h) => sel.split(",").map((x) => x.trim()).includes(h))
        ? {}
        : null,
  });
  assertEquals(opensLayoutMenu(null), false, "CA-01 : no target");
  assertEquals(opensLayoutMenu(el(["#nav-bar"])), true, "CA-01 : empty bar");
  assertEquals(
    opensLayoutMenu(el(["#nav-bar", "#urlbar"])),
    false,
    "CA-01 : address field keeps its menu",
  );
  assertEquals(
    opensLayoutMenu(el(["#nav-bar", "toolbarbutton"])),
    false,
    "CA-01 : buttons keep their menu",
  );
  assertEquals(
    opensLayoutMenu(el(["#titlebar", ".titlebar-buttonbox"])),
    false,
    "CA-01 : caption buttons are native",
  );
  assertEquals(opensLayoutMenu(el([])), false, "CA-01 : outside the bar");
}

function testInlineSpan(): void {
  const box = { left: 100, right: 300 };
  assertEquals(
    JSON.stringify(inlineSpan(box, false, 1000)),
    JSON.stringify({ left: 100, right: 300, width: 200 }),
    "left to right: as measured",
  );
  assertEquals(
    JSON.stringify(inlineSpan(box, true, 1000)),
    JSON.stringify({ left: 700, right: 900, width: 200 }),
    "right to left: from the window's right edge",
  );
  // Arabic: the sidebar on the right (card 0-960 of 1280), reload and
  // forward at 1200-1280, menu and window controls at 0-180. Measured from
  // the right, the field gets room, not 0 px (v0.9 test, defect 1).
  const card = inlineSpan({ left: 0, right: 960 }, true, 1280);
  const before = inlineSpan({ left: 1200, right: 1280 }, true, 1280);
  const place = placeUrlbar(card, before.right, 1280 - 180, 720);
  assertEquals(place.width, 618, "right to left: 80 % of the room (RC12)");
}

// A window and documents that record what leaveFullScreen does to them.
function fullScreenFakes(opts: {
  window?: boolean;
  page?: boolean;
  own?: boolean;
  slowExit?: boolean;
}) {
  const log: string[] = [];
  const listeners = new Map<string, () => void>();
  const exitDoc = (name: string, d: { fullscreenElement: unknown }) => ({
    get fullscreenElement() {
      return d.fullscreenElement;
    },
    exitFullscreen: () => {
      log.push(`${name} exit`);
      d.fullscreenElement = null;
      return opts.slowExit ? new Promise<void>(() => {}) : Promise.resolve();
    },
  });
  const page = exitDoc("page", { fullscreenElement: opts.page ? {} : null });
  const own = exitDoc("own", { fullscreenElement: opts.own ? {} : null });
  let full = opts.window === true;
  const win = {
    get fullScreen() {
      return full;
    },
    set fullScreen(v: boolean) {
      log.push(`window ${v}`);
      full = v;
      // Gecko reports the change a moment later, after Firefox has shown the toolbars.
      setTimeout(() => listeners.get("fullscreen")?.(), 5);
    },
    gBrowser: { selectedBrowser: { contentDocument: page } },
    addEventListener: (t: string, l: () => void) => listeners.set(t, l),
    removeEventListener: (t: string) => listeners.delete(t),
    setTimeout: (h: () => void, ms: number) =>
      setTimeout(h, ms) as unknown as number,
    clearTimeout: (id: number) => clearTimeout(id),
  };
  return { win, own, log, listeners };
}

async function testLeaveFullScreen(): Promise<void> {
  // #137: the page's full screen first, then the window's, each awaited.
  const both = fullScreenFakes({ window: true, page: true });
  const t0 = performance.now();
  await leaveFullScreen(both.win, both.own);
  assertEquals(
    both.log.join(","),
    "page exit,window false",
    "page first, then window",
  );
  assertEquals(both.win.fullScreen, false, "window left");
  assertEquals(both.listeners.size, 0, "fullscreen listener removed");
  assertEquals(
    performance.now() - t0 < 400,
    true,
    "did not wait for the timeout",
  );

  const own = fullScreenFakes({ own: true });
  await leaveFullScreen(own.win, own.own);
  assertEquals(
    own.log.join(","),
    "own exit",
    "the chrome document's own full screen",
  );

  const none = fullScreenFakes({});
  await leaveFullScreen(none.win, none.own);
  assertEquals(none.log.length, 0, "nothing to leave, nothing done");

  const refused = fullScreenFakes({ window: true });
  Object.defineProperty(refused.win, "fullScreen", {
    get: () => true,
    set: () => {
      throw new Error("not allowed");
    },
  });
  await leaveFullScreen(refused.win, refused.own);
  assertEquals(refused.listeners.size, 0, "a refused exit resolves at once");

  const stuck = fullScreenFakes({ page: true, slowExit: true });
  const t1 = performance.now();
  await leaveFullScreen(stuck.win, stuck.own);
  assertEquals(
    performance.now() - t1 >= EXIT_WAIT_MS - 50,
    true,
    "an exit that never answers is waited for at most EXIT_WAIT_MS",
  );
}

function testInFullScreen(): void {
  const doc = (p: boolean) => fullScreenFakes({ page: p });
  const a = doc(true);
  assertEquals(
    inPageFullScreen(a.win, a.own),
    true,
    "page",
  );
  assertEquals(
    inFullScreen(a.win, a.own),
    true,
    "page counts",
  );
  const w = fullScreenFakes({ window: true });
  assertEquals(
    inPageFullScreen(w.win, w.own),
    false,
    "window only",
  );
  assertEquals(
    inFullScreen(w.win, w.own),
    true,
    "window counts",
  );
  const n = fullScreenFakes({});
  assertEquals(
    inFullScreen(n.win, n.own),
    false,
    "neither",
  );
}

function testPaletteKey(): void {
  assertEquals(paletteKey(true, false), "open", "palette on, window");
  assertEquals(
    paletteKey(true, true),
    "leave-then-open",
    "palette on, full screen",
  );
  assertEquals(paletteKey(false, false), "firefox", "palette off, window");
  assertEquals(paletteKey(false, true), "firefox", "palette off, full screen");
}

function testFaviconBox(): void {
  // Tabbrowser rasterizes an SVG favicon at floor(16 x dpr) device px: the
  // box is that size in css px, so the raster is drawn 1:1.
  assertEquals(faviconBox(1), "16px", "100 %");
  assertEquals(faviconBox(1.25), "16px", "125 %");
  assertEquals(faviconBox(1.5), "16px", "150 %");
  assertEquals(faviconBox(2), "16px", "200 %");
  assertEquals(faviconBox(0.9), "15.555555555555555px", "90 %");
  assertEquals(faviconBox(0.875), "16px", "87.5 %");
  assertEquals(faviconBox(1.1), "15.454545454545453px", "110 %");
  // The device px are whole numbers whatever the ratio.
  for (const dpr of [0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]) {
    const device = parseFloat(faviconBox(dpr)) * dpr;
    assertEquals(Math.abs(device - Math.round(device)) < 1e-9, true, `${dpr}`);
  }
  assertEquals(faviconBox(0), "16px", "no ratio");
  assertEquals(faviconBox(Number.NaN), "16px", "unknown ratio");
}

function testToastDuration(): void {
  assertEquals(toastDuration({}), TOAST_MS, "a message");
  assertEquals(
    toastDuration({ action: { label: "Undo", run: () => {} } }),
    TOAST_ACTION_MS,
    "a message with a button stays longer",
  );
  assertEquals(
    toastDuration({
      action: { label: "Reset", run: () => {} },
      ms: TOAST_BRIEF_MS,
    }),
    TOAST_BRIEF_MS,
    "the zoom message is brief",
  );
}

function testToastPlacement(): void {
  const on = toastPlacement(
    { left: 300, width: 1000, bottom: 760 },
    { width: 1366, height: 768 },
  );
  assertEquals(on.centre, 800, "centred on the card");
  assertEquals(on.fromBottom, 8 + TOAST_GAP, "a gap above its bottom edge");
  const none = toastPlacement(null, { width: 1000, height: 600 });
  assertEquals(none.centre, 500, "no card yet: the window's middle");
  assertEquals(none.fromBottom, TOAST_GAP, "and the same gap");
}

async function testOneToastPlace(): Promise<void> {
  // Copy and tabs closed no longer draw their own notes: one place, one id.
  const here = (p: string) => new URL(p, import.meta.url);
  const copy = await Deno.readTextFile(here("../../hune-copy/index.ts"));
  const undo = await Deno.readTextFile(here("../../hune-tabs/undo.ts"));
  for (const [name, src] of [["hune-copy", copy], ["undo", undo]]) {
    assert(src.includes("showToast("), `${name} speaks through showToast`);
    assert(
      !src.includes("createElementNS"),
      `${name} draws no toast of its own`,
    );
  }
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "inlineSpan (right to left)", fn: testInlineSpan },
    { name: "toast duration", fn: testToastDuration },
    { name: "toast placement", fn: testToastPlacement },
    { name: "one place for confirmations", fn: testOneToastPlace },
    { name: "leaveFullScreen", fn: testLeaveFullScreen },
    { name: "inFullScreen", fn: testInFullScreen },
    { name: "paletteKey", fn: testPaletteKey },
    { name: "favicon box at a device pixel ratio", fn: testFaviconBox },
    { name: "parseMode", fn: testParseMode },
    { name: "resolveTheme", fn: testResolveTheme },
    { name: "nextMode", fn: testNextMode },
    { name: "earlierSleepers", fn: testEarlierSleepers },
    { name: "trCount", fn: testTrCount },
    { name: "compact shortcut", fn: testCompactShortcut },
    { name: "day groups", fn: testDayGroups },
    { name: "locale", fn: testLocale },
    { name: "placeUrlbar", fn: testPlaceUrlbar },
    {
      name:
        "CA-01 : the address aligns left, centre or right, and shows its domain",
      fn: testUrlbarAlignAndWidth,
    },
    { name: "placeUrlbar stays in the card", fn: testUrlbarStaysInCard },
    { name: "CA-01 : layout menu target", fn: testLayoutMenuTarget },
    {
      name: "#104 : the sidebar button opens the layout menu",
      fn: testSidebarButtonMenu,
    },
    { name: "#104 : the tab menu's four groups", fn: testTabMenuOrder },
    { name: "sleepingTitle", fn: testSleepingTitle },
    { name: "parseShortcuts", fn: testParseShortcuts },
    {
      name: "CA-01 : the layout motion's length is 0, 160, 240 or 320 ms",
      fn: testAnimationAndSpaceKeys,
    },
    {
      name: "the transparency setting: on, off, or the system's choice",
      fn: testReduceTransparency,
    },
    {
      name: "CA-01 : the layout menu's compact choices set the compact prefs",
      fn: testLayoutMenuChoices,
    },
    {
      name:
        "CA-01 : the sidebar's head takes the address and the top bar's buttons",
      fn: testSidebarHead,
    },
    {
      name: "CA-01 : Ctrl+1 to Ctrl+9 go to a space, shown on its dot",
      fn: testSpaceKeys,
    },
    {
      name:
        "#203 : a closing tab's parts lose their transitions, so the tab is freed",
      fn: testReleaseClosingTab,
    },
  ];
  await runTests("huneTheme.test.ts", tests);
}
