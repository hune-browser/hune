// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, check `ux-pages` (UX 06-1 and 06-2): Hune's
// library pages, on a fresh profile.
//   empty states   history, downloads and bookmarks draw one sentence, with no
//                  drawing over it; bookmarks also say how to get some and offer the
//                  import.
//   undo           a history row and a bookmark folder (with a bookmark in
//                  it) go without a question (no native confirm), the note at
//                  the bottom holds an Undo button, and the button brings the
//                  row, the folder and its bookmark back.
// Shots of each state go to shots/ for the pull request.

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

type M = MarionetteClient;

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "intl.locale.requested": "en-US",
};

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function content<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("content");
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `ux-pages-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

async function openPage(m: M, url: string): Promise<void> {
  await openTab(m, url);
  await poll(
    () =>
      content<boolean>(
        m,
        "return document.readyState === 'complete' && document.body.childElementCount > 0;",
      ),
    Boolean,
    20,
  );
  await sleep(500);
}

/** What the empty state of a page shows. */
const EMPTY = `
  const n = document.getElementById("nothing");
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  return {
    shown: shown(n),
    drawing: !!n?.querySelector("svg, img"),
    text: n?.querySelector(".empty-note")?.textContent ?? "",
    help: shown(document.getElementById("nothing-help")),
    action: shown(document.getElementById("nothing-import")),
  };
`;

interface Empty {
  shown: boolean;
  drawing: boolean;
  text: string;
  help: boolean;
  action: boolean;
}

export async function checkUxPages(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "ux-pages",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/pages/library.js",
      ),
    );
  const s = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3000);

    // ---- 06-2: the empty states.
    for (
      const [name, url, help] of [
        ["history", "about:history", false],
        ["downloads", "about:hune-downloads", false],
        ["bookmarks", "about:bookmarks", true],
      ] as const
    ) {
      await openPage(m, url);
      const r = await poll(
        () => content<Empty>(m, EMPTY),
        (e) => !!e?.shown,
        15,
      );
      d[`empty-${name}`] = r;
      await shot(m, `empty-${name}`);
      if (!r?.shown || r.drawing || !r.text) {
        fail(`${name}: the empty state is not one sentence alone`, r);
      }
      if (help && (!r?.help || !r.action)) {
        fail(`${name}: no way to bring bookmarks when there are none`, r);
      }
      if (!help && (r?.help || r?.action)) {
        fail(`${name}: an action nobody asked for in the empty state`, r);
      }
    }

    // The same empty states by night, for the shots.
    const mode = (v: string) =>
      chrome(m, `Services.prefs.setStringPref("hune.theme.mode", "${v}");`);
    await mode("night");
    for (const name of ["history", "bookmarks"]) {
      await openPage(m, `about:${name}`);
      await shot(m, `empty-${name}-night`);
    }
    await mode("day");

    // ---- 06-1: a history row goes, and Undo brings it back.
    await chrome(
      m,
      `return (async () => {
         const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         await PlacesUtils.history.insert({
           url: "https://example.com/ux-undo", title: "UX undo",
           visits: [{ date: new Date(Date.now() - 60000) }],
         });
         return true;
       })();`,
    );
    await openPage(m, "about:history");
    const ROW = `
      const row = [...document.querySelectorAll(".drow")].find((r) => r.textContent.includes("UX undo"));
    `;
    const there = () => content<boolean>(m, `${ROW} return !!row;`);
    await poll(there, Boolean, 15);
    await content(
      m,
      `${ROW} row.querySelector('button[aria-label="Remove from history"]').click(); return true;`,
    );
    const note = () =>
      content<{ on: boolean; button: boolean; text: string }>(
        m,
        `const b = document.getElementById("toast");
         return { on: !!b && b.classList.contains("on"),
           button: !!b?.querySelector("button.toast-act"), text: b?.textContent ?? "" };`,
      );
    const removed = await poll(
      async () => ({ gone: !(await there()), note: await note() }),
      (r) => r.gone && r.note.on,
      15,
    );
    d.historyRemoved = removed;
    await shot(m, "history-removed");
    if (!removed?.gone) fail("the history row stays after its trash", removed);
    else if (!removed.note.button) {
      fail("no Undo button on the note after a history removal", removed);
    } else {
      await content(
        m,
        `document.querySelector("#toast button.toast-act").click(); return true;`,
      );
      const back = await poll(there, Boolean, 15);
      d.historyBack = back;
      if (!back) fail("Undo does not bring the history row back", back);
    }

    // ---- 06-1: a bookmark folder goes without a question, and comes back.
    const ids = await chrome<string[]>(
      m,
      `return (async () => {
         const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         const nodes = await PlacesUtils.bookmarks.insertTree({
           guid: PlacesUtils.bookmarks.unfiledGuid,
           children: [{ title: "UX folder", type: PlacesUtils.bookmarks.TYPE_FOLDER,
             children: [{ title: "UX child", url: "https://example.com/ux-child" }] }],
         });
         return nodes.map((n) => n.guid);
       })();`,
    );
    await openPage(m, "about:bookmarks");
    const FOLDER = `
      const side = [...document.querySelectorAll("#folders .drow")].find((r) => r.textContent.includes("Other bookmarks"));
      if (side && !document.querySelector("#items .crumb b")?.textContent.includes("Other bookmarks")) side.click();
      const row = [...document.querySelectorAll("#items .drow")].find((r) => r.textContent.includes("UX folder"));
    `;
    const folderRow = () => content<boolean>(m, `${FOLDER} return !!row;`);
    await poll(folderRow, Boolean, 15);
    await shot(m, "bookmarks-before-delete");
    await content(
      m,
      `${FOLDER} row.querySelector('button[aria-label="Delete"]').click(); return true;`,
    );
    const treeOf = () =>
      chrome<{ folder: boolean; child: boolean }>(
        m,
        `return (async () => {
           const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
           const folder = await PlacesUtils.bookmarks.fetch(arguments[0]);
           const child = await PlacesUtils.bookmarks.fetch(arguments[1]);
           return { folder: !!folder, child: !!child };
         })();`,
        [ids[0], ids[1]],
      );
    const deleted = await poll(
      treeOf,
      (r) => !!r && !r.folder && !r.child,
      15,
    );
    d.folderDeleted = deleted;
    if (deleted?.folder) {
      fail(
        "the folder was not deleted (a question may be in the way)",
        deleted,
      );
    } else {
      await sleep(500);
      await shot(m, "bookmarks-deleted");
      const hasUndo = await content<boolean>(
        m,
        `return !!document.querySelector("#toast.on button.toast-act");`,
      );
      if (!hasUndo) {
        fail("no Undo button on the note after deleting a folder", hasUndo);
      } else {
        await content(
          m,
          `document.querySelector("#toast button.toast-act").click(); return true;`,
        );
        const back = await poll(
          treeOf,
          (r) => !!r && r.folder && r.child,
          15,
        );
        d.folderBack = back;
        if (!back?.folder || !back.child) {
          fail("Undo does not bring the folder and its bookmark back", back);
        }
      }
    }

    // ---- 06-1: a finished download leaves the list, and Undo adds it back.
    await chrome(
      m,
      `return (async () => {
         const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
         const list = await Downloads.getList(Downloads.ALL);
         const d = await Downloads.createDownload({
           source: "https://example.com/ux-undo.txt",
           target: PathUtils.join(PathUtils.tempDir, "ux-undo.txt"),
         });
         d.succeeded = true;
         await list.add(d);
         return true;
       })();`,
    );
    await openPage(m, "about:hune-downloads");
    const DL = `
      const row = [...document.querySelectorAll(".row")].find((r) => r.textContent.includes("ux-undo.txt"));
    `;
    const dlRow = () => content<boolean>(m, `${DL} return !!row;`);
    const inList = () =>
      chrome<boolean>(
        m,
        `return (async () => {
           const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
           const list = await Downloads.getList(Downloads.ALL);
           return (await list.getAll()).some((d) => d.source.url.endsWith("/ux-undo.txt"));
         })();`,
      );
    await poll(dlRow, Boolean, 15);
    await content(
      m,
      `${DL} row.querySelector('button[aria-label="Remove from the list"]').click(); return true;`,
    );
    const dlGone = await poll(inList, (v) => v === false, 15);
    d.downloadRemoved = dlGone;
    if (dlGone !== false) {
      fail("the download stays in the list after its x", dlGone);
    } else {
      const hasUndo = await poll(
        () =>
          content<boolean>(
            m,
            `return !!document.querySelector("#toast.on button.toast-act");`,
          ),
        Boolean,
        15,
      );
      if (!hasUndo) fail("no Undo button after removing a download", hasUndo);
      else {
        await content(
          m,
          `document.querySelector("#toast button.toast-act").click(); return true;`,
        );
        const back = await poll(inList, Boolean, 15);
        d.downloadBack = back;
        if (!back) {
          fail("Undo does not add the download back to the list", back);
        }
      }
    }
  } finally {
    await quit(s);
  }
}
