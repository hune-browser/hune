// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the Memory page's split (#375).
//   memory-parts  the spaces, the interface, the graphics process, the
//                 extensions and the other processes add up to the total; each
//                 extension the user added has its row, measured only when
//                 asked, and can be turned off and on again from it. Day and
//                 night shots on the CI runner.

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

type M = Session["m"];

const FILE = "hune/chrome/pages/memory.js";
const ID = "heavy@hune.test";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
};

/** An extension whose background page holds a few megabytes. */
function fixture(): string {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-ext-" });
  Deno.writeTextFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({
      manifest_version: 2,
      name: "Heavy test extension",
      version: "1.0",
      background: { scripts: ["background.js"] },
      browser_specific_settings: { gecko: { id: ID } },
    }),
  );
  Deno.writeTextFileSync(
    path.join(dir, "background.js"),
    "globalThis.held = Array.from({ length: 200000 }, (_, i) => ({ i, s: 'x' + i }));\n",
  );
  return dir;
}

async function run<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

const PAGE = `const d = gBrowser.selectedBrowser.contentDocument;`;

const READ = `${PAGE}
  const row = d.querySelector('#extensions .row[data-id="${ID}"]');
  return {
    total: Number(d.getElementById("total")?.dataset.bytes ?? 0),
    parts: [...d.querySelectorAll("#legend > span")].map((e) =>
      ({ label: e.firstChild.nextSibling?.textContent.trim(), bytes: Number(e.dataset.bytes) })),
    row: row ? { figure: row.querySelector(".mb").textContent,
      off: row.classList.contains("off"),
      button: row.querySelector("button")?.textContent ?? "" } : null,
  };`;

interface Read {
  total: number;
  parts: { label: string; bytes: number }[];
  row: { figure: string; off: boolean; button: string } | null;
}

export async function checkMemoryParts(
  bin: string,
  _d: Record<string, unknown>,
  found: Finding[],
) {
  const fail = (what: string, error: string) =>
    found.push(finding("memory-parts", what, error, "visible bug", FILE));
  for (const theme of ["day", "night"]) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": theme },
    });
    const ext = fixture();
    try {
      const m = s.m;
      await run(
        m,
        `const [dir] = arguments;
        return (async () => {
          const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
          const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
          await AddonManager.installTemporaryAddon(new FileUtils.File(dir));
          gBrowser.selectedTab = gBrowser.addTab("about:usage", {
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          });
        })();`,
        [ext],
      );
      const read = () => run<Read>(m, READ);
      const shot = async (name: string) => {
        const r = await m.send("WebDriver:TakeScreenshot", { full: true }) as
          | string
          | { value: string };
        const data = atob(typeof r === "string" ? r : r.value);
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        Deno.writeFileSync(
          path.join(OUT, "shots", `memory-parts-${theme}-${name}.png`),
          Uint8Array.from(data, (c) => c.charCodeAt(0)),
        );
      };
      let now = await poll(read, (r) => !!r?.row && r.total > 0, 30);
      const sum = now.parts.reduce((n, p) => n + p.bytes, 0);
      if (!now.total || Math.abs(sum - now.total) > now.total * 0.01) {
        fail("The parts add up to the total", JSON.stringify(now));
      }
      for (const label of ["Interface", "Extensions"]) {
        if (!now.parts.some((p) => p.label.startsWith(label))) {
          fail(`${label} is a part of its own`, JSON.stringify(now.parts));
        }
      }
      if (!now.row) {
        fail("The added extension has a row", JSON.stringify(now));
        continue;
      }
      if (now.row.figure !== "") {
        fail("No extension figure before it is asked", now.row.figure);
      }
      await run(
        m,
        `${PAGE} d.getElementById("measure-extensions").click();`,
      );
      now = await poll(read, (r) => !!r?.row?.figure, 30);
      if (!now.row?.figure.startsWith("≥")) {
        fail("Measure each gives the extension a figure", JSON.stringify(now));
      }
      await sleep(500);
      await shot("measured");
      // By the keyboard: a button that cannot take the focus fails here.
      const press =
        `${PAGE} const b = d.querySelector('#extensions .row[data-id="${ID}"] button');
        b.focus(); if (d.activeElement !== b) throw new Error("the keyboard cannot reach the button"); b.click();`;
      const active = () =>
        run<boolean>(
          m,
          `return (async () => {
            const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
            return (await AddonManager.getAddonByID("${ID}")).isActive;
          })();`,
        );
      await run(m, press);
      now = await poll(read, (r) => !!r?.row?.off, 20);
      if (await active() || !now.row?.off || now.row.button !== "Turn on") {
        fail("Turn off turns the extension off", JSON.stringify(now));
      }
      await run(m, press);
      now = await poll(read, (r) => r?.row?.off === false, 20);
      if (!await active()) {
        fail("Turn on turns it back on", JSON.stringify(now));
      }
    } finally {
      await quit(s);
      try {
        Deno.removeSync(ext, { recursive: true });
      } catch { /* still held on Windows */ }
    }
  }
}
