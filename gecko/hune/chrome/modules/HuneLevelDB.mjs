// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/leveldb_test.ts
//
// Reads the local storage of a Chromium profile (#333): a LevelDB folder,
// "Local Storage/leveldb". Reading only, from copies in memory, of a store
// this small (a few MB). Written here because every LevelDB package is a
// native module, which a page of the browser cannot load; the format is
// small and frozen (leveldb/doc: impl.md, log_format.md, table_format.md).
//
// CURRENT names the manifest; the manifest, a log of edits, says which
// tables and which log are live. Tables hold the older writes, the log the
// latest. Each write has a sequence number: the highest one of a key wins,
// and it can be a deletion. A damaged end of a log (the browser was killed)
// ends that log; anything else damaged throws. No Gecko here: tested from
// Deno (hune/leveldb_test.ts).

import { snappyUncompress } from "./HuneImportCore.mjs";

const BLOCK = 32768;
const TABLE_MAGIC = [0x57, 0xfb, 0x80, 0x8b, 0x24, 0x75, 0x47, 0xdb];

/** A cursor over bytes: LevelDB's varints, little-endian numbers and slices. */
class Reader {
  constructor(bytes, pos = 0) {
    this.bytes = bytes;
    this.pos = pos;
  }
  get done() {
    return this.pos >= this.bytes.length;
  }
  take(n) {
    if (this.pos + n > this.bytes.length) throw new Error("leveldb: cut short");
    this.pos += n;
    return this.bytes.subarray(this.pos - n, this.pos);
  }
  /** Up to 53 bits: file sizes and numbers, sequence numbers fit. */
  varint() {
    let out = 0;
    for (let m = 1;; m *= 128) {
      const b = this.take(1)[0];
      out += (b & 127) * m;
      if (b < 128) return out;
      if (m > 2 ** 56) throw new Error("leveldb: bad varint");
    }
  }
  fixed(n) {
    return this.take(n).reduceRight((out, b) => out * 256 + b, 0);
  }
  slice() {
    return this.take(this.varint());
  }
}

/** The records of a log file (the write-ahead log and the manifest). */
export function* logRecords(bytes) {
  let parts = [];
  for (let start = 0; start < bytes.length; start += BLOCK) {
    const r = new Reader(bytes.subarray(start, start + BLOCK));
    while (r.bytes.length - r.pos >= 7) {
      r.take(4); // the checksum
      const length = r.fixed(2);
      const type = r.fixed(1);
      if (!type || r.pos + length > r.bytes.length) return; // the unwritten or damaged end
      const data = r.take(length);
      if (type === 1 || type === 2) parts = [];
      parts.push(data);
      if (type === 1 || type === 4) yield concat(parts);
    }
  }
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The live tables and the oldest live log: { tables, log }, file numbers. */
export function manifestState(bytes) {
  const tables = new Set();
  let log = 0;
  for (const record of logRecords(bytes)) {
    const r = new Reader(record);
    while (!r.done) {
      const tag = r.varint();
      if (tag === 1) r.slice(); // comparator
      else if (tag === 2) log = r.varint();
      else if (tag === 3 || tag === 4 || tag === 9) r.varint(); // next file, last sequence, previous log
      else if (tag === 5) {
        r.varint();
        r.slice(); // compaction pointer
      } else if (tag === 6) {
        r.varint();
        tables.delete(r.varint());
      } else if (tag === 7) {
        r.varint();
        tables.add(r.varint());
        r.varint();
        r.slice();
        r.slice();
      } else throw new Error("leveldb: unknown edit");
    }
  }
  return { tables, log };
}

/** The block of a table at `offset`, uncompressed. */
function block(bytes, offset, size) {
  const raw = new Reader(bytes, offset).take(size + 1);
  const data = raw.subarray(0, size);
  if (raw[size] === 0) return data;
  if (raw[size] === 1) return snappyUncompress(data);
  throw new Error("leveldb: unknown compression");
}

/** The [key, value] entries of a block (keys share their start with the one before). */
function* entries(data) {
  const restarts = new Reader(data, data.length - 4).fixed(4);
  const r = new Reader(data.subarray(0, data.length - 4 - 4 * restarts));
  let key = new Uint8Array(0);
  while (!r.done) {
    const shared = r.varint();
    const rest = r.varint();
    const length = r.varint();
    key = concat([key.subarray(0, shared), r.take(rest)]);
    yield [key, r.take(length)];
  }
}

/** Every write of a table, in key order: { key, value, seq, deleted }. */
export function* tableWrites(bytes) {
  const foot = new Reader(bytes, bytes.length - 48);
  if (TABLE_MAGIC.some((b, i) => bytes[bytes.length - 8 + i] !== b)) throw new Error("leveldb: not a table");
  foot.varint();
  foot.varint(); // the meta index
  const index = block(bytes, foot.varint(), foot.varint());
  for (const [, handle] of entries(index)) {
    const at = new Reader(handle);
    for (const [k, value] of entries(block(bytes, at.varint(), at.varint()))) {
      // A key ends with its sequence number (7 bytes) and its type.
      const end = new Reader(k, k.length - 8);
      const type = end.fixed(1);
      yield { key: k.subarray(0, -8), value, seq: end.fixed(7), deleted: type === 0 };
    }
  }
}

/** Every write of a log, in order. */
export function* logWrites(bytes) {
  for (const record of logRecords(bytes)) {
    const r = new Reader(record);
    let seq = r.fixed(8);
    for (let left = r.fixed(4); left > 0; left--, seq++) {
      const deleted = r.fixed(1) === 0;
      yield { key: r.slice(), value: deleted ? null : r.slice(), seq, deleted };
    }
  }
}

const latin1 = (bytes) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};

/**
 * What a LevelDB folder holds now: a Map of its keys (one character a byte)
 * to their values. `read(name)` gives a file's bytes, null when missing.
 *
 * @param {string[]} names the folder's file names
 * @param {(name: string) => Promise<Uint8Array | null>} read
 */
export async function readLevelDB(names, read) {
  const current = await read("CURRENT");
  if (!current) return new Map();
  const manifest = await read(latin1(current).trim());
  if (!manifest) throw new Error("leveldb: no manifest");
  const { tables, log } = manifestState(manifest);
  const latest = new Map();
  const keep = (writes) => {
    for (const w of writes) {
      const key = latin1(w.key);
      if ((latest.get(key)?.seq ?? -1) <= w.seq) latest.set(key, w);
    }
  };
  for (const name of names) {
    const m = /^(\d+)\.(ldb|sst|log)$/.exec(name);
    if (!m) continue;
    const number = Number(m[1]);
    if (m[2] === "log" ? number < log : !tables.delete(number)) continue;
    const bytes = await read(name);
    if (!bytes) throw new Error("leveldb: unreadable file");
    keep(m[2] === "log" ? logWrites(bytes) : tableWrites(bytes));
  }
  // Without one of its tables, an older value could pass for the latest.
  if (tables.size) throw new Error("leveldb: missing table");
  const out = new Map();
  for (const [key, w] of latest) if (!w.deleted) out.set(key, w.value);
  return out;
}

/** Chromium's stored text: a byte for its form (0 UTF-16, 1 Latin-1), then it. */
function text(bytes) {
  if (bytes[0] === 1) return latin1(bytes.subarray(1));
  if (bytes[0] === 0) return new TextDecoder("utf-16le").decode(bytes.subarray(1));
  throw new Error("leveldb: unknown text");
}

/**
 * The local storage in what readLevelDB gave: a Map of web origins to their
 * [key, value] pairs. Entries are "_<origin>\0<key>"; an embedded site's own
 * storage ("https://a.example/^0https://top.example") is left out, as an
 * import writes top-level storage only.
 */
export function chromiumLocalStorage(store) {
  const out = new Map();
  for (const [name, value] of store) {
    const m = /^_(https?:\/\/[^\0/^]+)\/?\0/.exec(name);
    if (!m) continue;
    const key = Uint8Array.from(name.slice(m[0].length), (c) => c.charCodeAt(0));
    if (!out.has(m[1])) out.set(m[1], []);
    out.get(m[1]).push([text(key), text(value)]);
  }
  return out;
}
