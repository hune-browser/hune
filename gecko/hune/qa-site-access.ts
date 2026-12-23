// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `ext-site-access` (#328). Two extensions built
// here ask for all sites: a Manifest V3 one and a Manifest V2 one. In the
// row of the first, hune://extensions must offer "Site access", and what is
// chosen there must reach the running extension at once: "Only when I
// click" takes every site back, "All sites" gives them again. Turned off,
// the row still offers it. The V2 row shows it, not editable (Firefox
// cannot take back what a V2 extension was installed with).

import * as path from "@std/path";
import { zipSync } from "fflate";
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

const V3 = { id: "qa-sites-v3@hune.test", name: "Hune QA sites V3" };
const V2 = { id: "qa-sites-v2@hune.test", name: "Hune QA sites V2" };
const SITE = "https://site.example/";

function testXpi(dir: string, id: string, name: string, version: 2 | 3) {
  const file = path.join(dir, `${id}.xpi`);
  Deno.writeFileSync(
    file,
    zipSync({
      "manifest.json": new TextEncoder().encode(JSON.stringify({
        manifest_version: version,
        name,
        version: "1.0",
        browser_specific_settings: { gecko: { id } },
        ...(version === 3
          ? { host_permissions: ["<all_urls>"] }
          : { permissions: ["<all_urls>"] }),
      })),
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
    await install.install();
    for (let i = 0; i < 50 && !WebExtensionPolicy.getByID(id)?.active; i++) await new Promise((r) => setTimeout(r, 200));
    return !!WebExtensionPolicy.getByID(id)?.active;
  })();`;

/** The extension's row, opened: its "Site access" choice, if any. With
 *  `pick`, that option is clicked first, as a user does. */
const SITE_ACCESS = `
  const [name, pick] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (fn) => {
      for (let i = 0; i < 40; i++) { const v = fn(); if (v) return v; await wait(200); }
      return null;
    };
    const URL_ = "about:hune-extensions";
    let tab = gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.spec === URL_);
    if (!tab) tab = gBrowser.addTrustedTab(URL_);
    gBrowser.selectedTab = tab;
    const doc = () => tab.linkedBrowser.contentDocument;
    const rowOf = () => [...(doc()?.querySelectorAll("#extensions .ext") ?? [])]
      .find((r) => r.querySelector(".t")?.firstChild?.textContent === name);
    const row = await until(rowOf);
    if (!row) return { error: "no row" };
    const fold = row.querySelector("[aria-expanded]");
    if (fold.getAttribute("aria-expanded") !== "true") fold.click();
    const box = await until(() => {
      const next = rowOf()?.nextElementSibling;
      return next?.classList.contains("opts") ? next : null;
    });
    if (!box) return { error: "the row does not open" };
    const button = box.querySelector('[role=combobox][aria-label="Site access"]');
    if (!button) return { shown: false };
    if (pick) {
      button.click();
      const option = await until(() => doc().querySelector('.hui-option[data-value="' + pick + '"]'));
      if (!option) return { error: "no option " + pick };
      option.click();
      await wait(1000);
    }
    return { shown: true, text: button.textContent.trim(), disabled: button.disabled };
  })();`;

/** What the running extension may read, and what is stored for it. */
const ACCESS = `
  const [id, site] = arguments;
  return (async () => {
    const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
    return {
      running: WebExtensionPolicy.getByID(id)?.canAccessURI(Services.io.newURI(site)) ?? null,
      stored: (await ExtensionPermissions.get(id)).origins,
    };
  })();`;

const DISABLE = `
  const [id] = arguments;
  return (async () => {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const addon = await AddonManager.getAddonByID(id);
    await addon.disable();
    await new Promise((r) => setTimeout(r, 800));
    return !addon.isActive;
  })();`;

interface Choice {
  shown?: boolean;
  text?: string;
  disabled?: boolean;
  error?: string;
}

interface Access {
  running: boolean | null;
  stored: string[];
}

export async function checkExtSiteAccess(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-328-" });
  const bad = (what: string, seen: unknown) =>
    f.push(finding(
      "ext-site-access",
      what,
      JSON.stringify(seen),
      "visible bug",
      "hune/chrome/pages/extensions.js",
    ));
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "intl.locale.requested": "en-US",
      // The test extensions are built here, unsigned (the runtime allows it).
      "xpinstall.signatures.required": false,
    },
  });
  const run = async <T>(script: string, args: unknown[] = []) => {
    await s.m.setContext("chrome");
    return await s.m.executeScript(script, args) as T;
  };
  try {
    await poll(
      () => run<boolean>("return !!gBrowserInit.delayedStartupFinished;"),
      (v) => v === true,
    );
    await sleep(1500);
    for (const [ext, version] of [[V3, 3], [V2, 2]] as const) {
      const file = testXpi(dir, ext.id, ext.name, version);
      if (!await run<boolean>(INSTALL, [file, ext.id])) {
        bad(`harness: ${ext.name} is not installed and running`, ext.id);
        return;
      }
    }
    const before = await run<Access>(ACCESS, [V3.id, SITE]);
    d.installed = before;
    if (!before.running) {
      bad("harness: the V3 extension does not start with all sites", before);
      return;
    }

    const v2 = await run<Choice>(SITE_ACCESS, [V2.name, ""]);
    d.v2 = v2;
    if (!v2.shown || !v2.disabled || v2.text !== "All sites") {
      bad("the V2 extension's row does not show its fixed site access", v2);
    }

    const v3 = await run<Choice>(SITE_ACCESS, [V3.name, ""]);
    d.v3 = v3;
    if (!v3.shown || v3.disabled || v3.text !== "All sites") {
      bad("#328: the V3 extension's row does not offer Site access", v3);
      return;
    }
    for (const theme of ["day", "night"]) {
      await run(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [theme],
      );
      await sleep(600);
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      await Deno.writeFile(
        path.join(OUT, "shots", `ext-site-access-${theme}.png`),
        await s.m.takeScreenshot({ full: false }),
      );
    }

    for (
      const [pick, text, allowed] of [
        ["click", "Only when I click", false],
        ["all", "All sites", true],
      ] as const
    ) {
      const choice = await run<Choice>(SITE_ACCESS, [V3.name, pick]);
      const access = await run<Access>(ACCESS, [V3.id, SITE]);
      d[pick] = { choice, access };
      if (choice.text !== text || access.running !== allowed) {
        bad(
          `#328: "${text}" chosen, the running extension ${
            allowed ? "cannot read" : "still reads"
          } every site`,
          d[pick],
        );
      }
    }

    d.disabled = await run<boolean>(DISABLE, [V3.id]);
    const off = await run<Choice>(SITE_ACCESS, [V3.name, "click"]);
    const stored = await run<Access>(ACCESS, [V3.id, SITE]);
    d.off = { off, stored };
    if (off.text !== "Only when I click" || stored.stored.length) {
      bad(
        "turned off, the V3 extension's site access cannot be changed",
        d.off,
      );
    }
  } finally {
    await quit(s);
    Deno.removeSync(dir, { recursive: true });
  }
}
