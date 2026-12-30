// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for a Gecko worker (IOUtils, PathUtils); the logic is HuneBlockerCore.mjs, tested by hune/blocker_test.ts
//
// Downloads the filter lists that are due and compiles them, away from the
// main thread: it lives a few seconds, then HuneBlocker.sys.mjs ends it.
// Three steps, asked one by one:
//   download  the lists that are due, kept in memory;
//   build     compiles them with the copies on disk, into numbered files of
//             their own that Gecko can be asked to try;
//   keep      the build passed: its lists become the copies on disk. Until
//             then the last good copies, and what is known of them, stay.

import {
  compile,
  FORMAT,
  hash,
  looksLikeList,
  readText,
  rulesOf,
} from "resource://hune-modules/HuneBlockerCore.mjs";
import { videoTable } from "resource://hune-modules/HuneVideoRules.mjs";

const TIMEOUT_MS = 60000;
/** A list refused for its length for that long has really changed. */
const SURE_MS = 30 * 24 * 60 * 60 * 1000;

let dir = "";
let lists = [];
let state = { lists: {} };
/** Downloaded now and different from the copy on disk, by id. */
const fresh = new Map();
/** When each list that answered was asked, by id. */
const checked = new Map();

const markOf = (rules) => hash(rules).toString(36);

const statePath = () => PathUtils.join(dir, "state.json");
const copyPath = (list) => PathUtils.join(dir, list.id + ".txt.lz4");

/** The lists in use that are not asked for any more: their language is gone. */
const gone = () =>
  Object.keys(state.lists).filter((id) => !lists.some((l) => l.id === id));

/** The copy on disk, or null: never downloaded, damaged, or another list. */
const copyOf = (list) =>
  state.lists[list.id]?.url !== list.url
    ? null
    : IOUtils.readUTF8(copyPath(list), { decompress: true }).catch(() => null);

async function fetchList(list, length) {
  const response = await fetch(list.url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    // The list comes from the host it is asked from, no other is reached.
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const text = await readText(response);
  if (!looksLikeList(text, length, list.shrinks)) throw new Error("not a list");
  return text;
}

/**
 * { ids, marks, stale, build, errors, partial }: the lists that changed, the
 * mark of the rules of each, the last build; partial: one that never came yet
 * failed.
 */
async function download(message) {
  ({ dir, lists } = message);
  await IOUtils.makeDirectory(dir);
  state = await IOUtils.readJSON(statePath()).catch(() => null) ?? state;
  const now = Date.now();
  const errors = [];
  let partial = false;
  await Promise.all(lists.map(async (list) => {
    const known = state.lists[list.id];
    const copy = await copyOf(list);
    // A clock set back counts as due.
    const age = now - (known?.checked ?? 0);
    if (copy && !message.force && age >= 0 && age < list.every) return;
    try {
      const sure = now - (known?.kept ?? 0) > SURE_MS;
      const text = await fetchList(list, copy && !sure ? copy.length : 0);
      checked.set(list.id, now);
      if (text !== copy) fresh.set(list.id, text);
    } catch (e) {
      errors.push(list.id + ": " + e);
      partial ||= !copy;
    }
  }));
  return {
    ids: [...fresh.keys()],
    marks: Object.fromEntries(
      Array.from(fresh, ([id, text]) => [id, markOf([...rulesOf(text)].join("\n"))]),
    ),
    build: state.build ?? 0,
    stale: state.format !== FORMAT || state.build !== message.last ||
      gone().length > 0,
    errors,
    partial,
  };
}

/**
 * Compiles the downloaded lists named by `ids` with the copies of the
 * others, into the files of build number `build`; null without any list.
 * The network file starts with the name of a host only this build blocks
 * (random: a page must not guess it) and the mark of its rules.
 */
async function make({ build, ids }) {
  const texts = [];
  const langs = [];
  for (const list of lists) {
    const text = ids.includes(list.id) ? fresh.get(list.id) : await copyOf(list);
    if (!text) continue;
    texts.push(text);
    langs.push(list.lang);
  }
  if (!texts.length) return null;
  const { network, tables, everywhere, counts } = compile(texts, langs);
  tables.push(["video", videoTable(texts)]);
  const name = Array.from(
    crypto.getRandomValues(new Uint32Array(4)),
    (n) => n.toString(36),
  ).join("");
  const write = (file, text) =>
    IOUtils.writeUTF8(PathUtils.join(dir, `${file}-${build}.txt`), text);
  await write(
    "network",
    `! ${name}.invalid ${markOf(network)}\n` +
      `||${name}.invalid^\n${network}`,
  );
  await write(
    "hiding",
    tables.map(([name, text]) =>
      name + " " + (name === "always" ? JSON.stringify(text) : text)
    ).join("\n"),
  );
  return { everywhere, counts };
}

/** The build in use: its lists are the good copies from now on. */
async function keep({ build, ids }) {
  const now = Date.now();
  for (const list of lists) {
    if (ids.includes(list.id)) {
      const file = copyPath(list);
      await IOUtils.writeUTF8(file, fresh.get(list.id), {
        compress: true,
        tmpPath: file + ".tmp",
      });
    } else if (fresh.has(list.id) || !checked.has(list.id)) continue;
    state.lists[list.id] = {
      url: list.url,
      checked: checked.get(list.id),
      kept: now,
    };
  }
  if (build) {
    Object.assign(state, { format: FORMAT, build });
    for (const id of gone()) {
      delete state.lists[id];
      await IOUtils.remove(copyPath({ id }));
    }
  }
  await IOUtils.writeJSON(statePath(), state, {
    tmpPath: statePath() + ".tmp",
  });
}

const STEPS = { download, build: make, keep };

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ result: await STEPS[data.step](data) });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
