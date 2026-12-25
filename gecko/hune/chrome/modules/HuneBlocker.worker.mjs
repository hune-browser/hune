// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for a Gecko worker (IOUtils, PathUtils); the logic is HuneBlockerCore.mjs, tested by hune/blocker_test.ts
//
// Downloads the filter lists that are due and compiles them, away from the
// main thread: it lives a few seconds, then HuneBlocker.sys.mjs ends it.
// A list that does not answer, or answers something else, leaves the last
// good copy in place.

import {
  compile,
  FORMAT,
  looksLikeList,
} from "resource://hune-modules/HuneBlockerCore.mjs";
import { videoTable } from "resource://hune-modules/HuneVideoRules.mjs";

const TIMEOUT_MS = 60000;

async function download(list, known) {
  const headers = known?.etag ? { "If-None-Match": known.etag } : {};
  const response = await fetch(list.url, {
    headers,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error("HTTP " + response.status);
  const text = await response.text();
  if (!looksLikeList(text, known?.length)) throw new Error("not a list");
  return { text, etag: response.headers.get("etag") ?? "" };
}

async function readJSON(path) {
  try {
    return await IOUtils.readJSON(path);
  } catch {
    return null;
  }
}

/**
 * { build } is the new build's number, or 0 when nothing changed. `marker`
 * is a rule HuneBlocker.sys.mjs asks Gecko about, to know this very build
 * is in place.
 */
async function update({ dir, lists, force, last }) {
  await IOUtils.makeDirectory(dir);
  const statePath = PathUtils.join(dir, "state.json");
  const state = (await readJSON(statePath)) ?? { lists: {} };
  const now = Date.now();
  const errors = [];
  let changed = state.format !== FORMAT;
  await Promise.all(lists.map(async (list) => {
    const known = state.lists[list.id];
    const file = PathUtils.join(dir, list.id + ".txt.lz4");
    const have = known?.url === list.url && await IOUtils.exists(file);
    // A clock set back counts as due.
    const age = now - (known?.checked ?? 0);
    if (have && !force && age >= 0 && age < list.every) return;
    try {
      const fresh = await download(list, have ? known : null);
      if (fresh) {
        await IOUtils.writeUTF8(file, fresh.text, {
          compress: true,
          tmpPath: file + ".tmp",
        });
        changed = true;
      }
      state.lists[list.id] = {
        url: list.url,
        etag: fresh ? fresh.etag : known.etag,
        length: fresh ? fresh.text.length : known.length,
        checked: now,
      };
    } catch (e) {
      errors.push(list.id + ": " + e);
    }
  }));
  // Lists that ended Hune twice are tried again once one of them changed.
  if (changed) {
    await IOUtils.remove(PathUtils.join(dir, "reading"), { ignoreAbsent: true });
  }
  let build = 0;
  let counts = null;
  if (changed || !last) {
    const texts = [];
    for (const list of lists) {
      try {
        texts.push(
          await IOUtils.readUTF8(PathUtils.join(dir, list.id + ".txt.lz4"), {
            decompress: true,
          }),
        );
      } catch {
        // Never downloaded yet, or damaged: fetched again next time.
        delete state.lists[list.id];
      }
    }
    if (texts.length) {
      build = Math.max(last, state.build ?? 0) + 1;
      const made = compile(texts, [`||hune-blocker-${build}.invalid^`]);
      made.tables.push(["video", videoTable(texts)]);
      counts = made.counts;
      const network = PathUtils.join(dir, `network-${build}.txt`);
      const tables = PathUtils.join(dir, `hiding-${build}.txt`);
      await IOUtils.writeUTF8(network, made.network, {
        tmpPath: network + ".tmp",
      });
      await IOUtils.writeUTF8(
        tables,
        made.tables.map(([name, text]) =>
          name + " " + (name === "always" ? JSON.stringify(text) : text)
        ).join("\n"),
        { tmpPath: tables + ".tmp" },
      );
      state.format = FORMAT;
      state.build = build;
    }
  }
  await IOUtils.writeJSON(statePath, state, { tmpPath: statePath + ".tmp" });
  return { build, counts, errors };
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ result: await update(data) });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
