// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `private-allow` (#201, the steps of its
// report). An extension with a toolbar button and the proxy permission
// (as a VPN extension has) is installed for good from an unsigned .xpi
// built here, not allowed in private windows. A private window opened then
// does not list it (as it should). It is then allowed from its row of
// hune://extensions, by a click on the switch, as a user does; from then on
// the private window already open and a new one must list it, unpinned (in
// the extensions panel) and pinned (in the top bar), and still after a
// restart. Switched off again, a new private window leaves it out.

import * as path from "@std/path";
import { zipSync } from "fflate";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const ID = "qa-private-allow@hune.test";
const NAME = "Hune QA private allow";
const WIDGET = "qa-private-allow_hune_test-browser-action";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
  // The test extension is built here, unsigned (the runtime allows it).
  "xpinstall.signatures.required": false,
};

/** An unsigned .xpi with a toolbar button and the proxy permission. */
export function testXpi(dir: string): string {
  const enc = new TextEncoder();
  const file = path.join(dir, "qa-private-allow.xpi");
  Deno.writeFileSync(
    file,
    zipSync({
      "manifest.json": enc.encode(JSON.stringify({
        manifest_version: 2,
        name: NAME,
        version: "1.0",
        browser_specific_settings: { gecko: { id: ID } },
        permissions: ["proxy", "storage"],
        browser_action: { default_title: NAME, default_icon: "icon.svg" },
      })),
      "icon.svg": enc.encode(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#c0392b"/></svg>',
      ),
    }),
  );
  return file;
}

const INSTALL = `
  const [file, id] = arguments;
  return (async () => {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
    const install = await AddonManager.getInstallForFile(new FileUtils.File(file));
    const addon = await install.install();
    for (let i = 0; i < 50 && !WebExtensionPolicy.getByID(id); i++) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 1500));
    return { id: addon.id, temporary: addon.temporarilyInstalled, active: addon.isActive, signed: addon.signedState };
  })();`;

/** What a window shows of the extension: its policy, the top bar, the panel. */
const READ = `
  const [widget, id, which, shot] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let w;
    if (which === "new") {
      w = OpenBrowserWindow({ private: true });
      for (let i = 0; i < 100; i++) {
        if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
        await wait(200);
      }
      await w.delayedStartupPromise;
      await wait(2500);
    } else {
      w = [...Services.wm.getEnumerator("navigator:browser")].find((x) => x.document.documentElement.getAttribute("hune-qa-private") === which);
      if (!w) return { error: "no window " + which };
    }
    const doc = w.document;
    const shown = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const btn = doc.getElementById("unified-extensions-button");
    const out = {
      private: doc.documentElement.getAttribute("privatebrowsingmode") ?? "",
      allowed: WebExtensionPolicy.getByID(id)?.privateBrowsingAllowed ?? null,
      area: w.CustomizableUI.getPlacementOfWidget(widget)?.area ?? null,
      node: !!doc.getElementById(widget),
      toolbar: false, panel: false,
      button: btn ? shown(btn) : null,
    };
    const node = doc.getElementById(widget);
    out.toolbar = !!node && shown(node) && !!node.closest("#nav-bar");
    if (shot) {
      try {
        const W = Math.floor(w.innerWidth);
        const bmp = await w.browsingContext.currentWindowGlobal.drawSnapshot(new w.DOMRect(0, 0, W, 120), 1, "magenta");
        const c = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
        c.width = bmp.width; c.height = bmp.height;
        c.getContext("2d").drawImage(bmp, 0, 0);
        out.png = c.toDataURL("image/png");
      } catch (e) { out.shotError = String(e); }
    }
    try {
      await w.gUnifiedExtensions.togglePanel();
      for (let i = 0; i < 30 && w.gUnifiedExtensions.panel.state !== "open"; i++) await wait(150);
      await wait(600);
      out.panel = [...w.gUnifiedExtensions.panel.querySelectorAll("unified-extensions-item, .unified-extensions-item")]
        .some((e) => (e.getAttribute("extension-id") || e.dataset?.extensionid) === id && shown(e)) ||
        shown(w.gUnifiedExtensions.panel.querySelector("#" + CSS.escape(widget)));
      w.gUnifiedExtensions.panel.hidePopup();
      await wait(300);
    } catch (e) { out.panelError = String(e); }
    if (which === "new") {
      const tag = "w" + [...Services.wm.getEnumerator("navigator:browser")].length;
      doc.documentElement.setAttribute("hune-qa-private", tag);
      out.tag = tag;
    }
    return out;
  })();`;

/** Clicks "Allow in private windows" in the extension's row of
 *  hune://extensions, opened in a tab of the normal window. */
const CLICK_ALLOW = `
  const [name] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const w = [...Services.wm.getEnumerator("navigator:browser")].find((x) => !PrivateBrowsingUtils.isWindowPrivate(x));
    const tab = w.gBrowser.addTrustedTab("about:hune-extensions");
    w.gBrowser.selectedTab = tab;
    let document;
    for (let i = 0; i < 100; i++) {
      document = tab.linkedBrowser.contentDocument;
      if (document?.readyState === "complete" && document.getElementById("extensions")) break;
      await wait(200);
    }
    const page = tab.linkedBrowser.contentWindow.wrappedJSObject;
    const label = (page.HuneI18n?.t ?? ((s) => s))("Allow in private windows");
    const done = (r) => { w.gBrowser.removeTab(tab, { animate: false }); return r; };
    let row;
    for (let i = 0; i < 50 && !row; i++) {
      row = [...document.querySelectorAll("#extensions .ext")].find((r) => r.querySelector(".t")?.firstChild?.textContent === name);
      if (!row) await wait(200);
    }
    if (!row) return done({ error: "no row", url: document?.URL ?? null });
    const fold = row.querySelector("[aria-expanded]");
    if (fold.getAttribute("aria-expanded") !== "true") fold.click();
    const find = () => document.querySelector('#extensions .opts [role=switch][aria-label="' + label + '"]');
    let sw;
    for (let i = 0; i < 50 && !sw; i++) {
      sw = find();
      if (!sw) await wait(200);
    }
    if (!sw) return done({ error: "no switch", label });
    const before = sw.getAttribute("aria-checked");
    sw.click();
    await wait(3000);
    return done({ before, after: find()?.getAttribute("aria-checked") ?? null });
  })();`;

const PIN = `
  const [widget, area] = arguments;
  CustomizableUI.addWidgetToArea(widget, area);
  return CustomizableUI.getPlacementOfWidget(widget)?.area ?? null;`;

const PERMS = `
  const [id] = arguments;
  return (async () => {
    const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
    return (await ExtensionPermissions.get(id)).permissions.includes("internal:privateBrowsingAllowed");
  })();`;

type Seen = {
  private: string;
  allowed: boolean | null;
  area: string | null;
  node: boolean;
  toolbar: boolean;
  panel: boolean;
  button: boolean | null;
  tag?: string;
  error?: string;
  panelError?: string;
  png?: string;
  shotError?: string;
};

type M = Session["m"];

type Click = { before?: string; after?: string | null; error?: string };

async function chrome<T>(
  m: M,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

export async function checkPrivateAllow(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-201-" });
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-profile-" });
  const bad = (what: string, seen: unknown) =>
    f.push(finding(
      "private-allow",
      what,
      JSON.stringify(seen),
      "visible bug",
      "hune/chrome/pages/extensions.js",
    ));
  const read = async (m: M, which: string, shot = "") => {
    const seen = await chrome<Seen>(m, READ, [WIDGET, ID, which, !!shot]);
    if (seen.png) {
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      Deno.writeFileSync(
        path.join(OUT, "shots", `private-allow-${shot}.png`),
        Uint8Array.from(atob(seen.png.split(",")[1]), (c) => c.charCodeAt(0)),
      );
      delete seen.png;
    }
    return seen;
  };
  const listed = (s: Seen) => s.toolbar || s.panel;
  let s: Session | null = null;
  try {
    s = await start(bin, { profile, prefs: PREFS });
    let m = s.m;
    await sleep(2000);
    const installed = await chrome<{ active: boolean; temporary: boolean }>(
      m,
      INSTALL,
      [testXpi(dir), ID],
    );
    d.installed = installed;
    if (!installed.active || installed.temporary) {
      bad(
        "harness: the test extension is not installed for good and running",
        installed,
      );
      return;
    }

    const before = await read(m, "new");
    d.privateBefore = before;
    if (before.private !== "temporary") {
      bad("harness: the window opened is not a private window", before);
      return;
    }
    if (listed(before)) {
      bad(
        "harness: the extension is listed in a private window before it is allowed",
        before,
      );
      return;
    }

    const allow = await chrome<Click>(m, CLICK_ALLOW, [NAME]);
    d.allowClick = allow;
    if (allow.error || allow.before !== "false" || allow.after === null) {
      bad("harness: no switch to turn on", allow);
      return;
    }
    // The page turns a switch back when its change throws.
    if (allow.after !== "true") {
      bad("#201: the switch turned itself back off", allow);
      return;
    }
    d.permission = await chrome(m, PERMS, [ID]);
    if (d.permission !== true) {
      bad("#201: the switch did not grant the private permission", allow);
      return;
    }

    const open = await read(m, before.tag!);
    d.privateOpenAfter = open;
    if (!listed(open)) {
      bad(
        "#201: allowed from hune://extensions, it is not listed in the private window already open",
        open,
      );
    }
    const fresh = await read(m, "new");
    d.privateNewAfter = fresh;
    if (!listed(fresh)) {
      bad(
        "#201: allowed from hune://extensions, it is not listed in a new private window",
        fresh,
      );
    }

    d.pinned = await chrome(m, PIN, [WIDGET, "nav-bar"]);
    await sleep(800);
    const pinned = await read(m, "new", "pinned");
    d.privatePinned = pinned;
    if (!pinned.toolbar) {
      bad(
        "#201: allowed and pinned, its button is not in a private window's top bar",
        pinned,
      );
    }
    d.unpinned = await chrome(m, PIN, [WIDGET, "unified-extensions-area"]);
    await sleep(800);

    await quit(s);
    s = await start(bin, { profile, prefs: PREFS });
    m = s.m;
    await sleep(2500);
    const restarted = await read(m, "new");
    d.privateAfterRestart = restarted;
    if (!listed(restarted)) {
      bad(
        "#201: allowed, it is not listed in a private window after a restart",
        restarted,
      );
    }

    const deny = await chrome<Click>(m, CLICK_ALLOW, [NAME]);
    d.denyClick = deny;
    if (deny.error || deny.before !== "true" || deny.after === null) {
      bad("harness: no switch to turn off", deny);
      return;
    }
    if (deny.after !== "false") {
      bad("#201: the switch turned itself back on", deny);
      return;
    }
    const denied = await read(m, "new");
    d.privateDenied = denied;
    if (listed(denied)) {
      bad(
        "switched off again, it is still listed in a new private window",
        denied,
      );
    }
  } finally {
    if (s) await quit(s);
    Deno.removeSync(dir, { recursive: true });
    try {
      Deno.removeSync(profile, { recursive: true });
    } catch { /* still locked: the temp folder is cleaned later */ }
  }
}
