// SPDX-License-Identifier: MPL-2.0
//
// A small LevelDB folder written by hand, for the tests of the Chromium
// local storage import (#333: hune/leveldb_test.ts, hune/qa-import-signins.ts):
// one Snappy table with the older writes, one log with the latest, and the
// manifest that names them. Made-up values only.

const enc = new TextEncoder();

export interface Write {
  key: Uint8Array;
  /** null: the key is deleted. */
  value: Uint8Array | null;
}

const cat = (...parts: (Uint8Array | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => [...p]));

function varint(n: number): number[] {
  const out: number[] = [];
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128);
  return [...out, n];
}

const fixed = (n: number, bytes: number) =>
  Array.from({ length: bytes }, (_, i) => Math.floor(n / 256 ** i) % 256);

const slice = (b: Uint8Array) => cat(varint(b.length), b);

/** A log file: 32 KB blocks, a record cut in fragments where one ends. */
export function logFile(records: Uint8Array[]): Uint8Array {
  const out: number[] = [];
  for (const record of records) {
    let at = 0;
    let first = true;
    do {
      let room = 32768 - (out.length % 32768);
      if (room < 7) {
        out.push(...new Array(room).fill(0));
        room = 32768;
      }
      const n = Math.min(record.length - at, room - 7);
      const last = at + n === record.length;
      const type = first ? (last ? 1 : 2) : (last ? 4 : 3);
      out.push(0, 0, 0, 0, ...fixed(n, 2), type);
      for (let i = 0; i < n; i++) out.push(record[at + i]);
      at += n;
      first = false;
    } while (at < record.length);
  }
  return Uint8Array.from(out);
}

/** One write batch, its first write numbered `seq`. */
export const batch = (seq: number, writes: Write[]) =>
  cat(
    fixed(seq, 8),
    fixed(writes.length, 4),
    ...writes.map((w) =>
      w.value ? cat([1], slice(w.key), slice(w.value)) : cat([0], slice(w.key))
    ),
  );

/** Snappy with one literal and, for a value ending in a run, one copy. */
function snappy(data: Uint8Array): Uint8Array {
  const literal = (b: Uint8Array) =>
    cat([61 << 2, ...fixed(b.length - 1, 2)], b);
  let run = 0;
  while (
    run < 64 && data.length > run + 2 &&
    data[data.length - 1 - run] === data[data.length - 2 - run]
  ) run++;
  return run > 1
    ? cat(
      varint(data.length),
      literal(data.subarray(0, data.length - run)),
      [((run - 1) << 2) | 2, 1, 0],
    )
    : cat(varint(data.length), literal(data));
}

function blockOf(entries: [Uint8Array, Uint8Array][]): Uint8Array {
  let before = new Uint8Array(0);
  const body = entries.map(([key, value]) => {
    let shared = 0;
    while (shared < before.length && before[shared] === key[shared]) shared++;
    before = Uint8Array.from(key);
    return cat(
      varint(shared),
      varint(key.length - shared),
      varint(value.length),
      key.subarray(shared),
      value,
    );
  });
  return cat(...body, fixed(0, 4), fixed(1, 4));
}

/** A table: one data block, compressed or not, an index, a footer. */
export function tableFile(
  writes: Write[],
  seq: number,
  compressed = true,
): Uint8Array {
  const entries = writes.map((w, i) =>
    [
      cat(w.key, [w.value ? 1 : 0], fixed(seq + i, 7)),
      w.value ?? new Uint8Array(0),
    ] as [Uint8Array, Uint8Array]
  );
  const raw = blockOf(entries);
  const data = compressed ? snappy(raw) : raw;
  const handle = (at: number, size: number) => cat(varint(at), varint(size));
  const index = blockOf([[
    entries[entries.length - 1][0],
    handle(0, data.length),
  ]]);
  const meta = blockOf([]);
  const metaAt = data.length + 5;
  const indexAt = metaAt + meta.length + 5;
  const foot = cat(handle(metaAt, meta.length), handle(indexAt, index.length));
  return cat(
    data,
    [compressed ? 1 : 0, 0, 0, 0, 0],
    meta,
    [0, 0, 0, 0, 0],
    index,
    [0, 0, 0, 0, 0],
    foot,
    new Array(40 - foot.length).fill(0),
    [0x57, 0xfb, 0x80, 0x8b, 0x24, 0x75, 0x47, 0xdb],
  );
}

/** The manifest: `gone` was added then deleted by a compaction. */
export const manifestFile = (table: number, log: number, gone: number) => {
  const added = (n: number) =>
    cat(
      [7, 0],
      varint(n),
      varint(100),
      slice(enc.encode("a")),
      slice(enc.encode("z")),
    );
  return logFile([
    cat([1], slice(enc.encode("leveldb.BytewiseComparator")), added(gone)),
    cat(
      [2],
      varint(log),
      [9, 0, 3],
      varint(log + 1),
      [4],
      varint(99),
      [6, 0],
      varint(gone),
      added(table),
    ),
  ]);
};

/** Chromium's text: Latin-1 after a 1, UTF-16 after a 0. */
export function chromiumText(s: string): Uint8Array {
  const codes = [...Array(s.length).keys()].map((i) => s.charCodeAt(i));
  return codes.every((c) => c < 256)
    ? cat([1], codes)
    : cat([0], codes.flatMap((c) => fixed(c, 2)));
}

/** A local storage write: null deletes. */
export const item = (origin: string, key: string, value: string | null) => ({
  key: cat(enc.encode(`_${origin}`), [0], chromiumText(key)),
  value: value === null ? null : chromiumText(value),
});

const byKey = (a: Write, b: Write) => {
  for (let i = 0; i < Math.min(a.key.length, b.key.length); i++) {
    if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i];
  }
  return a.key.length - b.key.length;
};

/**
 * The files of a "Local Storage/leveldb" folder: `older` in a table,
 * `latest` in the log; and a table and a log that are no longer live, with
 * `stale`, which must not be read.
 */
export function levelDbFiles(
  older: Write[],
  latest: Write[],
  stale: Write[],
): Record<string, Uint8Array> {
  return {
    CURRENT: enc.encode("MANIFEST-000004\n"),
    "MANIFEST-000004": manifestFile(5, 6, 3),
    "000002.log": logFile([batch(900, stale)]),
    "000003.ldb": tableFile([...stale].sort(byKey), 950),
    "000005.ldb": tableFile([...older].sort(byKey), 1),
    "000006.log": logFile(latest.map((w, i) => batch(50 + i, [w]))),
    LOCK: new Uint8Array(0),
  };
}
