// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of RC15, the first-run tour
// (RC16). Each check measures what he saw.
//   rc16-tour-close   closing the tour's own window before its end does what
//                     "Open Hune" does: closed at the first step (theme
//                     picked), after a browser is chosen on the import step,
//                     and on the last step (a space added), Hune is set up
//                     (marked done, uBlock Origin chosen as its box says, the
//                     tour's spaces made, the theme kept) and nothing is
//                     imported without its button; run again from Settings
//                     and closed, the spaces stay as they were
//   rc16-import-back  the import step's "Change browser" and Back, with real
//                     clicks: a choice dropped imports nothing (Continue goes
//                     on, Back finds no browser chosen); Back and Continue keep
//                     a choice; a wrong browser imported, then "Change
//                     browser", says what came in, imports nothing, and the
//                     right browser then imports once; Back to an import that
//                     ran shows it done and Continue goes on (RC10, A5)

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { FIREFOX, openWelcome, plant, unplant } from "./qa-onboarding.ts";

type M = Session["m"];

const ZEN = { dir: "zen", profile: "Fixture" };
const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "intl.locale.requested": "en-US",
  // The tour is driven by the check, not opened in the first tab.
  "hune.onboarding.shown": true,
};

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc16-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a screenshot is evidence, not the check */ }
}

// ------------------------------------------------------------ tour close

/** What Hune holds after the tour's window was closed. */
export interface AfterClose {
  /** The window is gone. */
  closed: boolean;
  done: boolean;
  theme: string;
  adblock: string;
  spaces: string[];
  importDone: boolean;
  /** Bookmarks of the hand-made profiles found in Hune (their addresses). */
  marks: string[];
}

/** The step the window was closed on, and what that step changed. */
export type CloseAt = "theme" | "import" | "spaces";

/**
 * What is wrong after a close before the end (RC16): Hune must be set up as
 * "Open Hune" would set it, and nothing imported without its button.
 */
export function closeFaults(at: CloseAt, r: AfterClose | null): string[] {
  if (!r) return [`closed on ${at}: nothing could be read`];
  const out: string[] = [];
  const on = `closed on ${at}`;
  if (!r.closed) out.push(`${on}: the window stayed open`);
  if (!r.done) out.push(`${on}: the tour is not marked done`);
  if (r.adblock !== "on") {
    out.push(
      `${on}: uBlock Origin (ticked by default) not chosen (${
        r.adblock || "unset"
      })`,
    );
  }
  if (
    !r.spaces.some((s) => /personal/i.test(s)) ||
    !r.spaces.some((s) => /work/i.test(s))
  ) {
    out.push(`${on}: the tour's spaces (Personal, Work) were not made`);
  }
  if (at === "theme" && r.theme !== "night") {
    out.push(`${on}: the theme picked (night) was not kept (${r.theme})`);
  }
  if (at === "spaces" && !r.spaces.some((s) => /studies/i.test(s))) {
    out.push(`${on}: the space added on the step (Studies) was not made`);
  }
  if (r.importDone || r.marks.length) {
    out.push(
      `${on}: something was imported without its button (${r.marks.length} bookmarks)`,
    );
  }
  return out;
}

/** What is wrong when the tour run again from Settings is closed. */
export function rerunFaults(
  before: string[],
  after: string[] | null,
): string[] {
  if (!after) return ["run again and closed: the spaces could not be read"];
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [
    `run again and closed: the spaces changed (${before.join(", ")} -> ${
      after.join(", ")
    })`,
  ];
}

// Chrome scripts on the tour's own window, opened as Settings opens it.
const OPEN_TOUR = `
  window.__rc16tour = ChromeUtils.importESModule("resource://hune-modules/HuneFirstRun.sys.mjs")
    .HuneFirstRun.openWindow();
  return true;`;
const TOUR_READY = `
  const w = window.__rc16tour;
  const d = w?.document;
  const s = d?.querySelector(".step:not([hidden])");
  return !!d && d.readyState === "complete" && !!d.getElementById("next") && !!s && s.getBoundingClientRect().height > 0;`;
/**
 * A real click (mouse down and up through the window) on the first element
 * matching the selector, whose text holds the second argument when given.
 */
const TOUR_CLICK = `
  const [sel, text] = arguments;
  const w = window.__rc16tour;
  const e = [...w.document.querySelectorAll(sel)].find((x) => !text || x.textContent.includes(text));
  if (!e) return false;
  const r = e.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  // Firefox 161 dropped windowUtils.sendMouseEvent (hune/autotest-browser.ts).
  for (const [type, buttons] of [["mousedown", 1], ["mouseup", 0]]) {
    w.synthesizeMouseEvent(type, x, y, { button: 0, buttons, clickCount: 1 },
      { toWindow: true, isAsyncEnabled: false });
  }
  return true;`;
const TOUR_STEP = `
  return window.__rc16tour?.document?.querySelector(".step:not([hidden])")?.dataset.step ?? "";`;
/** As the window's own close button does (HuneFirstRun testHooks). */
const TOUR_CLOSE = `
  const w = window.__rc16tour;
  const e = new w.Event("close", { cancelable: true });
  if (w.dispatchEvent(e)) w.close();
  return true;`;
const TOUR_SHOT = `
  const w = window.__rc16tour;
  return (async () => {
    const bitmap = await w.browsingContext.currentWindowGlobal.drawSnapshot(null, 1, "white");
    const c = w.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = bitmap.width;
    c.height = bitmap.height;
    c.getContext("2d").drawImage(bitmap, 0, 0);
    return c.toDataURL("image/png").split(",")[1];
  })();`;
const SPACES = `
  return [...(document.getElementById("hune-spaces")?.querySelectorAll("[aria-label]") ?? [])]
    .map((e) => e.getAttribute("aria-label"));`;
/** Bookmarks of the hand-made profiles (their pages are on 127.0.0.1:9). */
const MARKS = `
  return (async () => {
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    const tree = await PlacesUtils.promiseBookmarksTree(PlacesUtils.bookmarks.rootGuid);
    const out = [];
    const walk = (n) => { if ((n.uri ?? "").startsWith("http://127.0.0.1:9/")) out.push(n.uri); for (const c of n.children ?? []) walk(c); };
    walk(tree);
    return out;
  })();`;

async function tourShot(m: M, name: string): Promise<void> {
  try {
    const b64: string = await m.executeScript(TOUR_SHOT);
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc16-${name}.png`),
      Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
    );
  } catch { /* evidence only */ }
}

async function tourClick(m: M, sel: string, text = ""): Promise<boolean> {
  const ok = await m.executeScript(TOUR_CLICK, [sel, text]);
  await sleep(250);
  return Boolean(ok);
}

async function openTour(m: M): Promise<boolean> {
  await m.setContext("chrome");
  await m.executeScript(OPEN_TOUR);
  return Boolean(await poll(() => m.executeScript(TOUR_READY), Boolean, 30));
}

async function readAfter(m: M, spacesLike: RegExp): Promise<AfterClose> {
  const closed = Boolean(
    await poll(
      () =>
        m.executeScript(
          "return !window.__rc16tour || window.__rc16tour.closed;",
        ),
      Boolean,
      15,
    ),
  );
  const spaces: string[] = await poll(
    () => m.executeScript(SPACES),
    (v: string[]) => Boolean(v?.some((s) => spacesLike.test(s))),
    15,
  ) ?? [];
  const prefs = await m.executeScript(`
    const p = Services.prefs;
    return { done: p.getBoolPref("hune.onboarding.done", false), theme: p.getStringPref("hune.theme.mode", ""),
      adblock: p.getStringPref("hune.adblock.choice", ""), importDone: p.getBoolPref("hune.import.done", false) };`);
  const marks: string[] = await m.executeScript(MARKS) ?? [];
  return { closed, spaces, marks, ...prefs };
}

export async function checkRc16TourClose(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc16-tour-close",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/pages/welcome.js",
      ),
    );
  for (const at of ["theme", "import", "spaces"] as CloseAt[]) {
    const s = await start(bin, { prefs: PREFS });
    const { m } = s;
    let base: string | undefined;
    const run: Record<string, unknown> = {};
    d[at] = run;
    try {
      if (at === "import") {
        base = await plant(s, {
          browsers: [FIREFOX, ZEN],
          origins: ["http://127.0.0.1:9"],
          bookmarks: 3,
          history: 3,
          cookies: 0,
        });
      }
      run.before = await m.executeScript(SPACES);
      if (!await openTour(m)) {
        fail(`closed on ${at}: the tour's window did not open`, run);
        continue;
      }
      if (at === "theme") {
        run.clicked = await tourClick(
          m,
          `[data-theme-choice="night"]`,
        );
      } else {
        // Continue to the step, with the tour's own button.
        for (let i = 0; i < 8; i++) {
          const step = await m.executeScript(TOUR_STEP);
          if (step === at) break;
          await tourClick(m, "#next");
          await poll(
            () => m.executeScript(TOUR_STEP),
            (v: string) => v !== step,
            10,
          );
        }
        run.step = await m.executeScript(TOUR_STEP);
        if (run.step !== at) {
          fail(`closed on ${at}: the tour did not reach the step`, run);
          continue;
        }
        if (at === "import") {
          await poll(
            () =>
              m.executeScript(
                `return window.__rc16tour.document.querySelectorAll(".browsers .browser").length;`,
              ),
            (n: number) => n >= 2,
            30,
          );
          run.clicked = await tourClick(
            m,
            ".browsers .browser",
            "Zen",
          );
          run.chosen = await m.executeScript(
            `return [...window.__rc16tour.document.querySelectorAll(".browsers .browser[aria-checked='true'] .name")].map((n) => n.textContent);`,
          );
        } else {
          run.clicked = await tourClick(
            m,
            "#space-add",
          );
        }
      }
      await tourShot(m, `close-${at}`);
      await m.executeScript(TOUR_CLOSE);
      const after = await readAfter(m, at === "spaces" ? /studies/i : /work/i);
      run.after = after;
      for (const fault of closeFaults(at, after)) fail(fault, run);
      await shot(m, `after-close-${at}`);

      // Run again from Settings, closed at once: the user's spaces stay.
      if (at === "theme" && after.done) {
        const kept = after.spaces;
        if (await openTour(m)) {
          await m.executeScript(TOUR_CLOSE);
          await sleep(3000);
          const again: string[] | null = await m.executeScript(SPACES);
          run.rerun = { kept, again };
          for (const fault of rerunFaults(kept, again)) fail(fault, run);
        } else {
          fail("run again: the tour's window did not open", run);
        }
      }
    } finally {
      await unplant(s, base);
      await quit(s);
    }
  }
}

// ------------------------------------------------------------ import back

/** The import step as SNAP reads it. */
export interface ImportSnap {
  step: string;
  checked: string[];
  rows: number;
  states: string[];
  summary: string;
  next: string;
  change: boolean;
  /** The browser chosen at each import that started, in order (RUNS). */
  runs: string[];
  importDone?: boolean;
}

/**
 * Content script: records the browser chosen each time an import starts
 * (its rows turn to waiting), for SNAP to read. The fixture profiles hold
 * the same addresses, which the importer does not bring twice: the
 * bookmarks alone cannot tell how many imports ran.
 */
export const RUNS = `
  window.__rc16runs = [];
  let busy = false;
  new MutationObserver(() => {
    const now = !!document.querySelector(".what .srow:is([data-state=waiting], [data-state=running])");
    if (now && !busy) {
      window.__rc16runs.push(document.querySelector(".browsers .browser[aria-checked='true'] .name")?.textContent ?? "?");
    }
    busy = now;
  }).observe(document.getElementById("browsers"), { subtree: true, attributes: true, attributeFilter: ["data-state"] });
  return true;`;

const SNAP = `
  const tiles = [...document.querySelectorAll(".browsers .browser")];
  const what = document.querySelector(".ob-import .what");
  const change = document.getElementById("change-source");
  const shown = what && !what.hidden && getComputedStyle(what).display !== "none";
  return {
    step: document.querySelector(".step:not([hidden])")?.dataset.step ?? "",
    checked: tiles.filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.querySelector(".name")?.textContent ?? ""),
    rows: shown ? what.querySelectorAll(".srow").length : 0,
    states: shown ? [...what.querySelectorAll(".srow")].map((r) => r.dataset.state ?? "") : [],
    summary: document.querySelector(".ob-import .imp-summary")?.textContent ?? "",
    next: document.getElementById("next").textContent,
    change: !!change && !change.hidden && change.getBoundingClientRect().width > 0,
    runs: [...(window.__rc16runs ?? [])],
  };`;

/**
 * What is wrong along the wrong-browser-then-back flow (RC16). `s` holds
 * the step's state at each point, by name.
 */
export function importBackFaults(
  s: Record<string, ImportSnap | null>,
): string[] {
  const out: string[] = [];
  const need = (k: string) => {
    if (!s[k]) out.push(`${k}: not read`);
    return s[k];
  };
  const first = need("first");
  if (
    first &&
    (first.checked.length !== 1 || !first.change ||
      first.next !== "Import and continue")
  ) {
    out.push(
      "a browser chosen: no Change browser button, or Continue does not say it imports",
    );
  }
  const cleared = need("cleared");
  if (
    cleared &&
    (cleared.checked.length || cleared.rows || cleared.change ||
      cleared.next !== "Continue" || !cleared.summary)
  ) {
    out.push(
      "Change browser: a browser stays chosen, the list stays, or Continue still imports",
    );
  }
  const skipped = need("skipped");
  if (
    skipped &&
    (skipped.step === "import" || skipped.importDone || skipped.runs.length)
  ) {
    out.push(
      "Continue with no browser chosen: it did not go on, or something was imported",
    );
  }
  const backEmpty = need("backEmpty");
  if (
    backEmpty &&
    (backEmpty.step !== "import" || backEmpty.checked.length ||
      backEmpty.next !== "Continue")
  ) {
    out.push(
      "Back to the import step after Change browser: a browser is chosen again",
    );
  }
  const wrong = need("wrong");
  if (
    wrong &&
    (wrong.checked.join() !== "Firefox" ||
      wrong.next !== "Import and continue" || !wrong.change)
  ) {
    out.push(
      "the wrong browser picked: not chosen, or Continue does not import it",
    );
  }
  const kept = need("kept");
  if (kept && kept.checked.join() !== "Firefox") {
    out.push("Back then Continue on the tour: the browser chosen was lost");
  }
  const imported = need("imported");
  if (
    imported &&
    (imported.step === "import" || imported.runs.join() !== "Firefox")
  ) {
    out.push("Import and continue: the wrong browser was not imported once");
  }
  const backDone = need("backDone");
  if (
    backDone &&
    (backDone.step !== "import" || !backDone.states.includes("done") ||
      backDone.states.some((x) => x === "waiting" || x === "running") ||
      backDone.next !== "Continue" || !backDone.change)
  ) {
    out.push(
      "Back after the import: not its done state with Continue and Change browser (RC10 A5)",
    );
  }
  const changed = need("changed");
  if (
    changed &&
    (changed.checked.length || changed.next !== "Continue" ||
      !/Firefox/.test(changed.summary) ||
      changed.runs.join() !== "Firefox")
  ) {
    out.push(
      "Change browser after an import: a browser stays chosen, nothing says what came in, or it imported again",
    );
  }
  const right = need("right");
  if (
    right &&
    (right.checked.join() !== "Zen" || right.states.includes("done") ||
      right.next !== "Import and continue")
  ) {
    out.push(
      "the right browser picked after the wrong one: Continue does not import it",
    );
  }
  const second = need("second");
  if (
    second &&
    (second.step === "import" || second.runs.join() !== "Firefox,Zen")
  ) {
    out.push(
      "the right browser: not imported once, or the wrong one imported again",
    );
  }
  const end = need("end");
  if (end && (end.step === "import" || end.runs.join() !== "Firefox,Zen")) {
    out.push(
      "Back then Continue after the second import: it imported again or did not go on",
    );
  }
  return out;
}

/** A real mouse click at the centre of what `find` (a content script) returns. */
async function press(m: M, find: string): Promise<boolean> {
  const at = await m.executeScript(`
    const e = (() => { ${find} })();
    if (!e) return null;
    e.scrollIntoView({ block: "nearest" });
    const r = e.getBoundingClientRect();
    return r.width && r.height ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null;`);
  if (!at) return false;
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x: at.x, y: at.y, origin: "viewport" },
        { type: "pointerDown", button: 0 },
        { type: "pointerUp", button: 0 },
      ],
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
  await sleep(300);
  return true;
}

const STEP =
  `return document.querySelector(".step:not([hidden])")?.dataset.step ?? "";`;
const BUTTON = (id: string) => `return document.getElementById("${id}");`;
const TILE = (name: string) =>
  `return [...document.querySelectorAll(".browsers .browser")].find((b) => (b.querySelector(".name")?.textContent ?? "") === "${name}");`;

export async function checkRc16ImportBack(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: PREFS });
  const { m } = s;
  let base: string | undefined;
  const snaps: Record<string, ImportSnap | null> = {};
  d.snaps = snaps;
  const fail = (what: string) =>
    f.push(
      finding(
        "rc16-import-back",
        what,
        JSON.stringify(snaps),
        "blocks daily use",
        "hune/chrome/pages/import.js",
      ),
    );
  let tab = "";
  // The step's state, with what Hune holds when `withData`.
  const snap = async (name: string, withData = false) => {
    const v = await m.executeScript(SNAP) as ImportSnap;
    if (withData) {
      await m.setContext("chrome");
      v.importDone = await m.executeScript(
        `return Services.prefs.getBoolPref("hune.import.done", false);`,
      );
      await m.send("WebDriver:SwitchToWindow", { handle: tab });
      await m.setContext("content");
    }
    snaps[name] = v;
    return v;
  };
  const waitStep = (pred: (v: string) => boolean, seconds = 60) =>
    poll(() => m.executeScript(STEP), pred, seconds);
  // Only the bookmarks and the history: quick, and no site asked for icons.
  const tickFew = () =>
    m.executeScript(`
      for (const i of document.querySelectorAll(".what input.check")) {
        if (i.checked !== ["bookmarks", "history"].includes(i.value)) i.click();
      }
      return true;`);
  try {
    base = await plant(s, {
      browsers: [FIREFOX, ZEN],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 3,
      history: 3,
      cookies: 0,
    });
    await openWelcome(m, "import");
    const got = await m.send("WebDriver:GetWindowHandle");
    tab = String(got?.value ?? got);
    await poll(
      () =>
        m.executeScript(
          `return document.querySelectorAll(".browsers .browser").length >= 2 && document.querySelectorAll(".what .srow").length > 0;`,
        ),
      Boolean,
      30,
    );
    await m.executeScript(`document.activeElement?.blur(); return true;`);
    await m.executeScript(RUNS);
    await snap("first");
    await shot(m, "import-first");

    // A choice dropped: nothing chosen, Continue goes on, nothing comes in.
    await press(m, BUTTON("change-source"));
    await snap("cleared");
    await shot(m, "import-cleared");
    await press(m, BUTTON("next"));
    await waitStep((v) => v !== "import", 15);
    await snap("skipped", true);
    await press(m, BUTTON("back"));
    await waitStep((v) => v === "import", 15);
    await snap("backEmpty");

    // The wrong browser, kept through the tour's Back and Continue.
    await press(m, TILE("Firefox"));
    await tickFew();
    await snap("wrong");
    await press(m, BUTTON("back"));
    await waitStep((v) => v === "language", 10);
    await press(m, BUTTON("next"));
    await waitStep((v) => v === "import", 10);
    await snap("kept");

    // Imported, then Back: done; Change browser: nothing more comes in.
    await press(m, BUTTON("next"));
    await waitStep((v) => v !== "import", 90);
    await snap("imported", true);
    await press(m, BUTTON("back"));
    await waitStep((v) => v === "import", 15);
    await snap("backDone");
    await shot(m, "import-back-done");
    await press(m, BUTTON("change-source"));
    await snap("changed", true);
    await shot(m, "import-changed");

    // The right browser: imported once, the wrong one not again.
    await press(m, TILE("Zen"));
    await tickFew();
    await snap("right");
    await shot(m, "import-right");
    await press(m, BUTTON("next"));
    await waitStep((v) => v !== "import", 90);
    await snap("second", true);
    await press(m, BUTTON("back"));
    await waitStep((v) => v === "import", 15);
    await press(m, BUTTON("next"));
    await waitStep((v) => v !== "import", 15);
    await sleep(1000);
    await snap("end", true);
    for (const fault of importBackFaults(snaps)) fail(fault);
  } catch (e) {
    fail(`the flow could not run: ${e instanceof Error ? e.message : e}`);
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}
