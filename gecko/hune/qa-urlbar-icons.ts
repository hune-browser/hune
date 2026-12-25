// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, check urlbar-icons (#408, #427): the address list's
// icons, before anything is typed and after. The profile is made by hand:
// each site's icon is stored under another form of its address than the one
// visited most (www or not, http or https, as after a redirect or an
// import). Both lists must show it, and every icon must be readable on its
// row, day and night, address on top, in the sidebar and in Ctrl+T's field.
// The first click in the empty field lists them, with nothing read before it
// (#427), and the new tab's "Recent links" read the same icons. Top sites or
// history off, and a private window, are respected.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.favicons.auto": false,
  "hune.update.enabled": false,
  "intl.locale.requested": "en-US",
};

/** Ctrl+T as typed: only a key opens the launcher. */
const ctrlT = (win: string) =>
  `((window, KeyboardEvent) => {
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"]
    .createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctl = new KeyboardEvent("", { key: "Control", code: "ControlLeft",
    keyCode: KeyboardEvent.DOM_VK_CONTROL });
  const t = new KeyboardEvent("", { key: "t", code: "KeyT",
    keyCode: KeyboardEvent.DOM_VK_T });
  tip.keydown(ctl);
  tip.keydown(t);
  tip.keyup(t);
  tip.keyup(ctl);
  return true;
})(${win}, ${win}.KeyboardEvent)`;

/** Visited most; the address its icon is stored under; the icon drawn. */
const SITES: [string, string | null, string][] = [
  ["https://black.example/", "https://www.black.example/", "black"],
  ["http://www.white.example/", "https://white.example/", "white"],
  ["https://www.colour.example/", "https://colour.example/", "colour"],
  ["https://import.example/", "http://www.import.example/", "black"],
  ["https://disc.example/", "https://disc.example/", "disc"],
  ["https://none.example/", null, ""],
];

interface Row {
  url: string;
  globe: boolean;
  plate: boolean;
  /** Share of the icon's pixels at 2:1 or more against what is under it. */
  seen: number;
}

const PAGE = Deno.readTextFileSync(
  new URL("./qa-urlbar-icons-page.js", import.meta.url),
);

/** Runs a function of qa-urlbar-icons-page.js in the browser. */
const call = <T>(
  s: Session,
  fn: "seed" | "read" | "pills",
  arg: unknown,
) =>
  s.m.executeScript(`${PAGE}\nreturn ${fn}(arguments[0]);`, [arg]) as Promise<
    T
  >;

/** A real click in the empty address field. */
async function clickField(s: Session): Promise<void> {
  const [x, y] = await s.m.executeScript(
    `const r = gURLBar.inputField.getBoundingClientRect();
     return [Math.round(r.x + Math.min(80, r.width / 2)), Math.round(r.y + r.height / 2)];`,
  ) as number[];
  await s.m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", duration: 0, x, y },
        { type: "pointerDown", button: 0 },
        { type: "pointerUp", button: 0 },
      ],
    }],
  });
}

/** The links the address list holds without reading anything. */
const held = (s: Session) =>
  s.m.executeScript(
    `return ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs")
       .AboutNewTab.getTopSites().length;`,
  ) as Promise<number>;

async function shot(s: Session, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `${name}.png`),
      await s.m.takeScreenshot({ full: false }),
    );
  } catch (e) {
    // A shot is evidence, not the check: said, not failed.
    console.warn(`[qa] shot ${name} not written: ${e}`);
  }
}

export async function checkUrlbarIcons(
  bin: string,
  details: Record<string, unknown>,
  findings: Finding[],
): Promise<void> {
  const name = "urlbar-icons";
  const first = await start(bin, { prefs: QUIET });
  const profile = first.profile;
  await call(first, "seed", SITES);
  await quit(first);
  const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");
  const wanted = (rows: Row[], where: string, all = true) => {
    for (const [url, stored] of SITES) {
      const mine = rows.filter((r) => host(r.url) === host(url));
      const bad = (what: string) =>
        findings.push(
          finding(name, host(url), what, "visible bug", where),
        );
      if (all && !mine.length) bad("not listed");
      for (const r of mine) {
        if (stored && r.globe) bad(`globe for ${r.url}, its icon is stored`);
        if (!stored && !r.globe) bad("an icon from nowhere");
        if (r.seen < 0.06) bad(`icon lost in its row (${r.seen.toFixed(2)})`);
        if (r.plate && !/black|white/.test(host(url)) && !/import/.test(url)) {
          bad("a plate it does not need");
        }
      }
    }
  };
  for (const theme of ["day", "night"]) {
    for (const at of ["top", "sidebar"]) {
      const s = await start(bin, {
        profile,
        prefs: {
          ...QUIET,
          "hune.theme.mode": theme,
          "hune.urlbar.position": at,
        },
      });
      try {
        await sleep(2000);
        const where = `${theme}, address ${at}`;
        const pills = await call<Row[]>(s, "pills", null);
        await shot(s, `urlbar-icons-${theme}-${at}-newtab`);
        if (!pills.length) {
          findings.push(
            finding(name, "new tab", "no link drawn", "visible bug", where),
          );
        }
        wanted(pills, `${where}, new tab`, false);
        if (await held(s)) {
          findings.push(
            finding(name, "start-up", "links read", "visible bug", where),
          );
        }
        await clickField(s);
        const clicked = await call<Row[]>(s, "read", null);
        await shot(s, `urlbar-icons-${theme}-${at}-click`);
        wanted(clicked, `${where}, first click`);
        await s.m.executeScript(
          "gURLBar.view.close(); gURLBar.handleRevert(); gBrowser.selectedBrowser.focus();",
        );
        await sleep(500);
        // Ctrl+T first: the launcher reads the links of the empty list
        // (hune-launcher/links.ts), the address field then shows the same.
        await s.m.executeScript(`return ${ctrlT("window")};`);
        await sleep(1500);
        const launcher = await call<Row[]>(s, "read", "");
        await shot(s, `urlbar-icons-${theme}-${at}-ctrlt`);
        wanted(launcher, `${where}, Ctrl+T`);
        await s.m.executeScript(
          "gURLBar.view.close(); gURLBar.handleRevert(); gBrowser.selectedBrowser.focus();",
        );
        await sleep(500);
        const empty = await call<Row[]>(s, "read", "");
        await shot(s, `urlbar-icons-${theme}-${at}-empty`);
        wanted(empty, `${where}, nothing typed`);
        const typed = await call<Row[]>(s, "read", "example");
        await shot(s, `urlbar-icons-${theme}-${at}-typed`);
        wanted(typed, `${where}, typed`);
        details[where] = { pills, clicked, empty, typed, launcher };
      } finally {
        await quit(s);
      }
    }
  }
  // What the settings hide stays hidden on the first click.
  const bad = (what: string, got: unknown) =>
    findings.push(
      finding(name, what, JSON.stringify(got), "visible bug", "first click"),
    );
  for (
    const [pref, hosts] of [
      ["browser.urlbar.suggest.topsites", []],
      ["browser.urlbar.suggest.history", ["colour.example"]],
    ] as [string, string[]][]
  ) {
    const s = await start(bin, {
      profile,
      prefs: {
        ...QUIET,
        // Both written each time: a pref set once stays in the profile.
        "browser.urlbar.suggest.topsites": true,
        "browser.urlbar.suggest.history": true,
        [pref]: false,
      },
    });
    try {
      await sleep(2000);
      await clickField(s);
      const got = (await call<Row[]>(s, "read", null)).map((r) => host(r.url));
      if (got.join() !== hosts.join()) bad(`${pref} off`, got);
    } finally {
      await quit(s);
    }
  }
  const s = await start(bin, {
    profile,
    prefs: { ...QUIET, "browser.urlbar.suggest.history": true },
  });
  const chrome = <T>(script: string) => s.m.executeScript(script) as Promise<T>;
  /** A mousedown on a window's address field, then what it held read. */
  const press = async (win: string, button: number, focused: boolean) => {
    await chrome(
      `const w = ${win};
       w.gURLBar.view.close();
       if (${focused}) w.gURLBar.focus(); else w.gBrowser.selectedBrowser.focus();
       w.gURLBar.inputField.dispatchEvent(
         new w.MouseEvent("mousedown", { bubbles: true, button: ${button} }));`,
    );
    await sleep(1500);
    return await held(s);
  };
  /** The sites a private window's empty field lists, after a Ctrl+T too. */
  const privateRows = async (ctrl: boolean) => {
    const w = "window.huneQaPrivate";
    if (ctrl) {
      await chrome(`return ${ctrlT(w)};`);
      await sleep(1500);
      const open = await chrome<boolean>(
        `return ${w}.document.documentElement.hasAttribute("hune-launcher");`,
      );
      if (!open) bad("private window: no launcher", open);
    }
    await chrome(
      `const bar = ${w}.gURLBar;
       bar.focus();
       bar.value = "";
       bar.startQuery({ searchString: "", allowAutofill: false });`,
    );
    await sleep(1500);
    const rows = await chrome<string[]>(
      `const view = ${w}.gURLBar.view;
       return !view.isOpen ? [] : [...view.panel.querySelectorAll(".urlbarView-row")]
         .map((r) => r.result?.payload?.url).filter(Boolean);`,
    );
    await chrome(
      `${w}.gURLBar.view.close(); ${w}.gURLBar.handleRevert();
       ${w}.gBrowser.selectedBrowser.focus();`,
    );
    return rows;
  };
  try {
    await sleep(2000);
    // A right click, and a click in a focused field, read and open nothing.
    let n = await press("window", 2, false);
    if (n) bad("right click", n);
    n = await press("window", 0, true);
    if (n) bad("click in a focused field", n);
    await chrome(
      "window.huneQaPrivate = OpenBrowserWindow({ private: true }); return true;",
    );
    await sleep(3000);
    n = await press("window.huneQaPrivate", 0, false);
    if (n) bad("private window reads on a click", n);
    let rows = await privateRows(true);
    if (rows.length || await held(s)) bad("private window after Ctrl+T", rows);
    // The control: the same press in a normal window does read.
    await chrome("window.focus(); return true;");
    n = await press("window", 0, false);
    if (!n) bad("the same click in a normal window", n);
    rows = await privateRows(false);
    if (rows.length) bad("private window, links held", rows);
    // Cleared history leaves nothing in memory.
    await chrome(
      `return ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs")
         .PlacesUtils.history.clear().then(() => true);`,
    );
    await sleep(500);
    n = await held(s);
    if (n) bad("links held after history is cleared", n);
  } finally {
    await quit(s);
  }
}
