// SPDX-License-Identifier: MPL-2.0
//
// The parts of hune/autotest.ts that need no browser: plan, journal and
// resume, the manifest-driven cleanup and its guard, finding ids, baseline,
// run comparison, report, shutdown decision, profile copy, import counts,
// seeded sequences. Every profile here is made by hand in a temporary folder.

import {
  assert,
  assertEquals,
  assertNotEquals,
  assertStringIncludes,
} from "@std/assert";
import * as path from "@std/path";
import {
  applyBaseline,
  asyncBody,
  type AutoFinding,
  batches,
  buildReport,
  categoryOf,
  cleanupPlan,
  compareCounts,
  compareRuns,
  copyAllowed,
  countChromiumBookmarks,
  type Counts,
  dedupe,
  findingId,
  fromQaReport,
  type IconCounts,
  iconNote,
  iconsExcused,
  interrupted,
  isInside,
  makeFinding,
  type ManifestEntry,
  mayDelete,
  memoryGrowth,
  memoryRetained,
  parseJournal,
  parseProfilesIni,
  pickProfile,
  plan,
  protectedPaths,
  redact,
  renderReport,
  resumeDecision,
  rng,
  runName,
  shutdownBlocker,
  unusedProfile,
} from "./autotest-core.ts";
import { sequence } from "./qa-monkey.ts";
import { geometryDiff, keyArgs } from "./autotest-browser.ts";
import { copyProfile, layOut } from "./autotest-import.ts";
import { benchTable, summarize } from "./autotest-bench.ts";

const W = "C:\\Users\\u\\AppData\\Local\\Temp\\hune-autotest\\run1";
const ENV = (k: string) =>
  ({
    APPDATA: "C:\\Users\\u\\AppData\\Roaming",
    LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local",
    USERPROFILE: "C:\\Users\\u",
  })[k];

Deno.test("finding ids stay the same when only numbers, URLs and paths change", () => {
  const a = findingId(
    "explore",
    "layout",
    'after "resize 900": #urlbar drawn past the window: 0,0,1450,40 in 1440x900',
  );
  const b = findingId(
    "explore",
    "layout",
    'after "resize 700": #urlbar drawn past the window: 0,0,710,40 in 700x900',
  );
  assertEquals(a, b);
  assertNotEquals(
    a,
    findingId("explore", "layout", "the page is too small or missing"),
  );
  assertEquals(
    findingId("qa", "x", "error at https://a.example/x?1"),
    findingId("qa", "x", "error at https://b.example/y"),
  );
  assert(/^explore\/layout\/[0-9a-f]{8}$/.test(a));
});

Deno.test("dedupe keeps one finding per id with a count", () => {
  const f = makeFinding(
    "monkey",
    "hang",
    "Hune stopped answering",
    "blocks daily use",
  );
  const out = dedupe([
    f,
    { ...f },
    makeFinding("monkey", "crash", "Hune exited", "blocks daily use"),
  ]);
  assertEquals(out.length, 2);
  assertEquals(out[0].count, 2);
});

Deno.test("redact takes URLs and user paths out, keeps local fixtures", () => {
  const t = redact(
    "failed https://bank.example/account?id=3 and file:///C:/Users/u/x.html, C:\\Users\\u\\AppData\\Roaming\\zen\\p ok http://127.0.0.1:4000/a",
  );
  assert(!t.includes("bank.example"));
  assert(!t.includes("AppData"));
  assert(t.includes("http://127.0.0.1:4000/a"));
});

Deno.test("plan: full, quick, only/skip, and --multi copies run together", () => {
  const full = plan({ quick: false });
  assertEquals(full.map((s) => s.id), [
    "qa",
    "explore",
    "monkey",
    "import",
    "compare",
  ]);
  const quick = plan({ quick: true });
  assertEquals(quick.map((s) => s.id), ["qa", "explore", "monkey"]);
  assertEquals(
    plan({ quick: true, only: ["import"] }).map((s) => s.id),
    ["import"],
  );
  assert(quick.find((s) => s.id === "qa")!.args.includes("--only"));
  assert(
    quick.find((s) => s.id === "monkey")!.args.join(" ").includes(
      "--minutes 2",
    ),
  );
  assertEquals(
    plan({ quick: false, only: ["explore", "import"], skip: ["import"] }).map((
      s,
    ) => s.id),
    ["explore"],
  );
  const multi = plan({ quick: false, only: ["explore", "monkey"], multi: 3 });
  assertEquals(multi.map((s) => s.id), [
    "explore-0",
    "explore-1",
    "explore-2",
    "monkey-0",
    "monkey-1",
    "monkey-2",
  ]);
  assertEquals(batches(multi).map((b) => b.length), [3, 3]);
  assertEquals(batches(full).map((b) => b.length), [1, 1, 1, 1, 1]);
  const m = plan({ quick: false, only: ["monkey"], monkeyMinutes: 30 })[0];
  assert(m.timeout >= 30 * 60);
});

Deno.test("journal: a cut line is ignored; resume skips finished and interrupted steps", () => {
  const text = [
    JSON.stringify({ step: "qa", status: "start", t: 1 }),
    JSON.stringify({ step: "qa", status: "done", t: 2 }),
    JSON.stringify({ step: "explore", status: "start", t: 3 }),
    '{"step":"monkey","sta',
  ].join("\n");
  const lines = parseJournal(text);
  assertEquals(lines.length, 3);
  assertEquals(interrupted(lines), ["explore"]);
  assertEquals(resumeDecision(lines, "qa", false), "skip-finished");
  assertEquals(resumeDecision(lines, "explore", false), "skip-interrupted");
  assertEquals(resumeDecision(lines, "explore", true), "run");
  assertEquals(resumeDecision(lines, "monkey", false), "run");
});

Deno.test("cleanup: only from the manifest, in order, inside the work folder", () => {
  const m: ManifestEntry[] = [
    { kind: "dir", path: W },
    { kind: "dir", path: `${W}\\install` },
    {
      kind: "install",
      dir: `${W}\\install`,
      uninstaller: `${W}\\install\\unins000.exe`,
    },
    { kind: "process", pid: 42, image: "deno.exe" },
    { kind: "regKey", key: "HKCU\\Software\\Classes\\HuneURL" },
    {
      kind: "regBackup",
      key: "HKCU\\Software\\RegisteredApplications",
      file: `${W}\\registry\\0.reg`,
    },
    {
      kind: "fileBackup",
      path:
        "C:\\Users\\u\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Hune.lnk",
      copy: `${W}\\shortcuts\\Hune.lnk`,
    },
  ];
  const plan = cleanupPlan(m, W, protectedPaths(ENV));
  assertEquals(plan.map((a) => a.do), [
    "kill",
    "uninstall",
    "deleteKey",
    "importReg",
    "restoreFile",
    "delete",
    "delete",
  ]);
  const deletes = plan.filter((a) => a.do === "delete").map((a) =>
    (a as { path: string }).path
  );
  assertEquals(deletes, [`${W}\\install`, W]);
});

Deno.test("cleanup refuses the user's own Hune, Zen, profile folders and foreign keys", () => {
  const prot = protectedPaths(ENV);
  const m: ManifestEntry[] = [
    { kind: "dir", path: "C:\\Users\\u\\AppData\\Roaming\\Hune" },
    { kind: "dir", path: "C:\\Users\\u\\AppData\\Local\\Hune\\Profiles" },
    { kind: "dir", path: "C:\\Users\\u\\AppData\\Roaming\\zen" },
    { kind: "dir", path: "C:\\Users\\u\\AppData\\Local" },
    { kind: "dir", path: "C:\\Users\\u\\AppData\\Local\\Temp\\other" },
    {
      kind: "install",
      dir: "C:\\Users\\u\\AppData\\Local\\Programs\\Hune",
      uninstaller: "C:\\Users\\u\\AppData\\Local\\Programs\\Hune\\unins000.exe",
    },
    {
      kind: "install",
      dir: `${W}\\install`,
      uninstaller: "C:\\Windows\\unins000.exe",
    },
    {
      kind: "regKey",
      key: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    },
    { kind: "regKey", key: "HKLM\\Software\\Hune" },
    {
      kind: "regBackup",
      key: "HKCU\\Software\\Classes\\.htm\\OpenWithProgids",
      file: "C:\\evil.reg",
    },
    {
      kind: "fileBackup",
      path: "C:\\Users\\u\\Documents\\cv.docx",
      copy: `${W}\\cv.docx`,
    },
    { kind: "process", pid: 7, image: "explorer.exe" },
  ];
  const plan = cleanupPlan(m, W, prot);
  assert(plan.every((a) => a.do === "refuse"), JSON.stringify(plan, null, 1));
  assertEquals(plan.length, m.length);
  // A parent of a protected place is refused even inside the work folder.
  assert(!mayDelete(W, W, [...prot, `${W}\\keep`]));
  assert(mayDelete(`${W}\\tmp`, W, prot));
  assert(isInside("c:/users/u/appdata/local/temp/hune-autotest/run1/x", W));
});

Deno.test("shutdown only when asked, armed, reported, and nothing froze", () => {
  const ok = {
    requested: true,
    armed: true,
    reportWritten: true,
    interruptedSteps: [],
    rebootedDuringRun: false,
  };
  assertEquals(shutdownBlocker(ok), null);
  assert(shutdownBlocker({ ...ok, requested: false }));
  assert(shutdownBlocker({ ...ok, armed: false }));
  assert(shutdownBlocker({ ...ok, reportWritten: false }));
  assert(
    shutdownBlocker({ ...ok, interruptedSteps: ["monkey"] })!.includes(
      "monkey",
    ),
  );
  assert(shutdownBlocker({ ...ok, rebootedDuringRun: true }));
});

Deno.test("copy filter: history, bookmarks, cookies, tabs, extensions; never passwords, form data, caches or locks", () => {
  for (
    const f of [
      "places.sqlite",
      "places.sqlite-wal",
      "favicons.sqlite",
      "cookies.sqlite",
      "sessionstore.jsonlz4",
      "sessionstore-backups/recovery.jsonlz4",
      "extensions.json",
      "zen-sessions.jsonlz4",
    ]
  ) {
    assert(copyAllowed(f, "gecko"), f);
  }
  for (
    const f of [
      "logins.json",
      "key4.db",
      "formhistory.sqlite",
      "parent.lock",
      "cache2/entries/x",
      "storage/default/x",
      "cert9.db",
      "prefs.js",
      "places.sqlite-shm",
    ]
  ) {
    assert(!copyAllowed(f, "gecko"), f);
  }
  for (
    const f of [
      "Bookmarks",
      "History",
      "History-wal",
      "History-journal",
      "Favicons",
      "Network/Cookies",
      "Extensions/abc/1.0/manifest.json",
    ]
  ) {
    assert(copyAllowed(f, "chromium"), f);
  }
  for (
    const f of [
      "Login Data",
      "Web Data",
      "LOCK",
      "Cache/data_0",
      "Extensions/abc/1.0/background.js",
      "Local State",
    ]
  ) {
    assert(!copyAllowed(f, "chromium"), f);
  }
});

Deno.test("profiles.ini: relative and absolute paths, the install's default wins", () => {
  const root = path.join("C:", "r", "zen");
  const text = [
    "[Profile1]",
    "Name=work",
    "IsRelative=1",
    "Path=Profiles/b.work",
    "",
    "[Profile0]",
    "Name=default",
    "IsRelative=1",
    "Path=Profiles/a.default",
    "Default=1",
    "",
    "[Profile2]",
    "Name=abs",
    "IsRelative=0",
    "Path=D:\\p\\c",
    "",
    "[Install123]",
    "Default=Profiles/b.work",
    "",
  ].join("\r\n");
  const list = parseProfilesIni(text, root);
  assertEquals(list.length, 3);
  assertEquals(list[2].path, "D:\\p\\c");
  assertEquals(pickProfile(list)!.name, "work");
  assertEquals(
    pickProfile(parseProfilesIni("[Profile0]\nName=x\nPath=P/x\n", root))!.name,
    "x",
  );
  assertEquals(pickProfile([]), null);
});

Deno.test("Chromium bookmarks are counted from every root, folders left out", () => {
  const json = {
    roots: {
      bookmark_bar: {
        type: "folder",
        children: [{ type: "url" }, {
          type: "folder",
          children: [{ type: "url" }, { type: "url" }],
        }],
      },
      other: { type: "folder", children: [{ type: "url" }] },
      synced: { type: "folder", children: [] },
    },
  };
  assertEquals(countChromiumBookmarks(json), 4);
  assertEquals(countChromiumBookmarks(null), 0);
});

Deno.test("import counts: history held to 90 days, favicons against Hune's bookmarks, verdicts", () => {
  const rows = compareCounts(
    {
      bookmarks: 100,
      history: 5000,
      history90: 800,
      cookies: 300,
      tabs: 10,
      extensions: 4,
    },
    {
      bookmarks: 100,
      history: 790,
      cookies: 100,
      tabs: 10,
      extensions: 3,
      favicons: 60,
    },
  );
  const by = Object.fromEntries(rows.map((r) => [r.kind, r]));
  assertEquals(by.bookmarks.verdict, "ok");
  assertEquals(by.history.source, 800);
  assertEquals(by.history.verdict, "ok");
  assertEquals(by.cookies.verdict, "low");
  assertEquals(by.extensions.verdict, "low");
  assertEquals(by.favicons.source, 100);
  assertEquals(by.favicons.verdict, "low");
  assertEquals(
    compareCounts({ bookmarks: 10 }, { bookmarks: 30 })[0].verdict,
    "high",
  );
  assertEquals(compareCounts({}, {})[0].verdict, "n/a");
});

Deno.test("import icons: only a proven 'no icon' is excused; sites that did not answer have their own budget; the copy counted alone", () => {
  // Zen-like: 166 bookmarks, 135 with an icon. The 31 others: 4 not a
  // public web site, 25 of sites that answered with no icon, 2 of a site
  // that gave its icon (the pass missed them: still counted against Hune).
  const icons: IconCounts = {
    missing: 31,
    notAskable: 4,
    ofNoIconSites: 25,
    ofUnansweredSites: 0,
    ofFoundSites: 2,
    ofPendingSites: 0,
    notInPass: 0,
    sites: {
      total: 101,
      found: 80,
      noIcon: 21,
      timeout: 0,
      error: 0,
      pending: 0,
    },
    running: false,
    runs: 1,
  };
  assertEquals(iconsExcused(icons), 29);
  assertEquals(iconsExcused(null), 0);
  const by = (source: Counts, hune: Counts) =>
    Object.fromEntries(compareCounts(source, hune).map((r) => [r.kind, r]));
  const ok = by({ bookmarks: 166, favicons: 47, faviconPages: 46 }, {
    bookmarks: 166,
    favicons: 135,
    iconsCopied: 46,
    icons,
  });
  assertEquals(ok.favicons.source, 137);
  assertEquals(ok.favicons.verdict, "ok");
  assertEquals(ok.sourceIcons.source, 46);
  assertEquals(ok.sourceIcons.hune, 46);
  assertEquals(ok.sourceIcons.verdict, "ok");
  assertEquals(ok.iconSites.source, 101);
  assertEquals(ok.iconSites.hune, 101);
  assertEquals(ok.iconSites.verdict, "ok");

  // The verifier's case: the finder returns nothing for every site. Each
  // site timed out or failed: nothing is excused, and both rows fail.
  const broken: IconCounts = {
    ...icons,
    missing: 125,
    ofNoIconSites: 0,
    ofUnansweredSites: 121,
    ofFoundSites: 0,
    sites: {
      total: 101,
      found: 0,
      noIcon: 0,
      timeout: 60,
      error: 41,
      pending: 0,
    },
  };
  const lie = by({ bookmarks: 166, faviconPages: 46 }, {
    bookmarks: 166,
    favicons: 41,
    iconsCopied: 46,
    icons: broken,
  });
  assertEquals(lie.favicons.source, 162);
  assertEquals(lie.favicons.verdict, "low");
  assertEquals(lie.iconSites.hune, 0);
  assertEquals(lie.iconSites.verdict, "low");

  // A few dead sites of old bookmarks: within the budget (10 %).
  const few = by({ bookmarks: 166 }, {
    bookmarks: 166,
    favicons: 135,
    icons: {
      ...icons,
      sites: {
        total: 101,
        found: 80,
        noIcon: 13,
        timeout: 5,
        error: 3,
        pending: 0,
      },
    },
  });
  assertEquals(few.iconSites.source, 101);
  assertEquals(few.iconSites.hune, 93);
  assertEquals(few.iconSites.verdict, "ok");
  // Past it: a finding, whatever the favicon ratio says.
  const many = by({ bookmarks: 166 }, {
    bookmarks: 166,
    favicons: 135,
    icons: {
      ...icons,
      sites: {
        total: 101,
        found: 80,
        noIcon: 6,
        timeout: 10,
        error: 5,
        pending: 0,
      },
    },
  });
  assertEquals(many.iconSites.verdict, "low");

  // Sites still pending or missed are not excused.
  const pending = by({ bookmarks: 166 }, {
    bookmarks: 166,
    favicons: 120,
    icons: { ...icons, missing: 46, ofNoIconSites: 10, ofPendingSites: 30 },
  });
  assertEquals(pending.favicons.source, 152);
  assertEquals(pending.favicons.verdict, "low");

  // The copy is held to what it stored, not to every icon Hune has: icons
  // the network added cannot hide a copy that stored nothing.
  const lost = by({ bookmarks: 100, favicons: 90, faviconPages: 90 }, {
    bookmarks: 100,
    favicons: 99,
    iconsCopied: 0,
  });
  assertEquals(lost.sourceIcons.source, 90);
  assertEquals(lost.sourceIcons.hune, 0);
  assertEquals(lost.sourceIcons.verdict, "low");
  assertEquals(by({}, {}).sourceIcons.verdict, "n/a");
  assertEquals(by({}, {}).iconSites.verdict, "n/a");
  assertStringIncludes(iconNote(icons), "25 of sites with none");
  assertStringIncludes(iconNote(broken), "60 timed out, 41 failed");
});

Deno.test("a seed gives the same monkey sequence; another seed another", () => {
  assertEquals(sequence(1234, 50), sequence(1234, 50));
  assertNotEquals(sequence(1234, 50), sequence(1235, 50));
  const r = rng(7);
  const xs = Array.from({ length: 1000 }, r);
  assert(xs.every((x) => x >= 0 && x < 1));
});

Deno.test("memory growth is a trend, first quarter against last", () => {
  assertEquals(memoryGrowth([1, 2, 3]), null);
  assertEquals(
    memoryGrowth([500, 500, 510, 520, 900, 1000, 1100, 1200]),
    { from: 500, to: 1150, ratio: 2.3 },
  );
});

Deno.test("memory retained: a leak needs both a ratio and megabytes", () => {
  // Monkey 20261208-103019Z: the trend went 1137 to 1829 MB with 17 then
  // 56 tabs open on average; only one tab against one tab tells a leak.
  assert(!memoryRetained(900, 1000).leak);
  assert(memoryRetained(900, 1400).leak);
  assert(memoryRetained(900, 1150).leak);
  assert(!memoryRetained(700, 900).leak, "200 MB is not more than 200 MB");
  assert(!memoryRetained(1200, 1480).leak, "280 MB but only 23 %");
  assert(!memoryRetained(300, 450).leak, "50 % but only 150 MB");
  assertEquals(memoryRetained(1000, 1555).ratio, 1.56);
});

Deno.test("baseline and two runs compared: new, fixed, persisting", () => {
  const a = makeFinding(
    "explore",
    "menus",
    "the tab menu has no sleep entry (RC6 B5)",
    "visible bug",
  );
  const b = makeFinding(
    "monkey",
    "hang",
    "Hune stopped answering",
    "blocks daily use",
  );
  const c = makeFinding(
    "import",
    "import",
    "zen import: cookies below the source (1 of 3)",
    "visible bug",
  );
  const { fresh, known } = applyBaseline([a, b], {
    known: { [a.id]: "issue 70" },
  });
  assertEquals(fresh, [b]);
  assertEquals(known, [a]);
  const cmp = compareRuns(
    { findings: [a, b] },
    {
      findings: [b, c],
      phases: [{
        phase: "monkey",
        step: "monkey",
        status: "pass",
        seconds: 1,
        findings: 1,
      }, {
        phase: "import",
        step: "import",
        status: "fail",
        seconds: 1,
        findings: 1,
      }],
    },
  );
  assertEquals(cmp.added.map((f) => f.id), [c.id]);
  assertEquals(cmp.persisting.map((f) => f.id), [b.id]);
  // explore did not run in the second run: its finding is not "fixed".
  assertEquals(cmp.fixed, []);
});

Deno.test("report: phases, findings by severity, no URL of a profile, baseline applied", () => {
  const f: AutoFinding = makeFinding(
    "import",
    "import",
    "favicon fetch failed for https://private.example/a",
    "cosmetic",
    {
      error: "at https://private.example/a",
    },
  );
  const g = makeFinding(
    "monkey",
    "hang",
    "Hune stopped answering during a monkey burst",
    "blocks daily use",
    { seed: 99 },
  );
  const report = buildReport({
    run: runName(new Date("2026-12-07T23:00:00Z")),
    machine: {
      started: "2026-12-07T23:00:00Z",
      ended: "2026-12-08T05:00:00Z",
      seconds: 21600,
      os: "windows 10.0",
    },
    steps: [
      { step: "qa", phase: "qa", journal: "done" },
      { step: "monkey", phase: "monkey", journal: "timeout" },
      { step: "import", phase: "import", journal: "done" },
      { step: "compare", phase: "compare", journal: "interrupted" },
    ],
    results: {
      qa: fromQaReport({
        ok: true,
        checks: [{ check: "pages", ok: true, seconds: 3 }],
        findings: [],
      }, 10),
      monkey: {
        phase: "monkey",
        ok: false,
        seconds: 300,
        findings: [g],
        metrics: {},
      },
      import: {
        phase: "import",
        ok: true,
        seconds: 60,
        findings: [f],
        metrics: {
          rows: [{ browser: "zen", kind: "bookmarks", source: 3, hune: 3 }],
        },
      },
      compare: null,
    },
    baseline: null,
    cleanup: { ok: true, refused: [], failed: [] },
  });
  assertEquals(report.format, "hune-autotest/1");
  assertEquals(report.run, "20261207-230000Z");
  assertEquals(report.phases.map((p) => p.status), [
    "pass",
    "timeout",
    "pass",
    "interrupted",
  ]);
  assertEquals(report.findings[0].severity, "blocks daily use");
  const md = renderReport(report);
  assert(!md.includes("private.example"));
  assert(!JSON.stringify(report).includes("private.example"));
  assert(md.includes("--seed 99"));
  assert(md.includes("## What looks wrong"));
  assert(md.includes("| zen | bookmarks | 3 | 3 |"));
});

Deno.test("keys and geometry helpers", () => {
  assertEquals(keyArgs("ctrl+shift+t"), ["t", "KeyT", "T", ["ctrl", "shift"]]);
  assertEquals(keyArgs("ctrl+1"), ["1", "Digit1", "1", ["ctrl"]]);
  assertEquals(keyArgs("escape")[2], "ESCAPE");
  const g = {
    tabs: [[0, 40, 200, 36]],
    page: [210, 40, 1200, 800],
    url: null,
    side: [0, 0, 200, 900],
    mode: "",
  };
  assertEquals(geometryDiff(g, { ...g, page: [211, 40, 1200, 800] }), []);
  assertEquals(geometryDiff(g, { ...g, tabs: [[0, 60, 200, 36]] }).length, 1);
  assertEquals(geometryDiff(g, { ...g, mode: "icons" }), ["mode:  -> icons"]);
});

Deno.test("bench table: medians and the ratio to the other browser", () => {
  const r = (n: number) => ({
    startMs: n,
    idleProcesses: 6,
    idleMB: 400,
    loadMs: null,
    tenTabsMB: 900,
    tenTabsProcesses: 12,
    scrollFps: 60,
    longFrames: 0,
  });
  const h = summarize([r(1000), r(3000), r(2000)]);
  assertEquals(h.startMs, 2000);
  assertEquals(h.loadMs, null);
  const t = benchTable(h, { ...h, idleMB: 800 }, "Zen");
  assertEquals(t.find((x) => x.metric === "idleMB")!.ratio, 0.5);
});

Deno.test("a hand-made profile is copied with the allow list and laid out like the browser's", () => {
  const tmp = Deno.makeTempDirSync({ prefix: "hune-autotest-test-" });
  try {
    const src = path.join(tmp, "src");
    Deno.mkdirSync(path.join(src, "sessionstore-backups"), { recursive: true });
    Deno.mkdirSync(path.join(src, "cache2"), { recursive: true });
    for (
      const f of [
        "places.sqlite",
        "cookies.sqlite",
        "logins.json",
        "key4.db",
        "parent.lock",
        "sessionstore-backups/recovery.jsonlz4",
        "cache2/x",
      ]
    ) {
      Deno.writeTextFileSync(path.join(src, f), "hand made");
    }
    const root = path.join(tmp, "copy");
    const dir = layOut({
      browser: "zen",
      tile: "Zen",
      family: "gecko",
      profile: src,
      layout: "zen",
    }, root);
    const r = copyProfile(src, dir, "gecko");
    assertEquals(r.copied, 3);
    const names = [...Deno.readDirSync(dir)].map((e) => e.name).sort();
    assertEquals(names, [
      "cookies.sqlite",
      "places.sqlite",
      "sessionstore-backups",
    ]);
    assert(
      Deno.readTextFileSync(path.join(root, "Roaming", "zen", "profiles.ini"))
        .includes("Path=Profiles/autotest.copy"),
    );
    const cdir = layOut({
      browser: "chrome",
      tile: "Chrome",
      family: "chromium",
      profile: src,
      layout: "Google/Chrome/User Data",
    }, root);
    const state = JSON.parse(
      Deno.readTextFileSync(path.join(path.dirname(cdir), "Local State")),
    );
    assertEquals(Object.keys(state), ["profile"]);
  } finally {
    Deno.removeSync(tmp, { recursive: true });
  }
});

Deno.test("asyncBody wraps only scripts that await, once", () => {
  assertEquals(asyncBody("return 1;"), "return 1;");
  const wrapped = asyncBody("await x(); return arguments[0];");
  assert(wrapped.startsWith("return (async () => {"));
  assert(wrapped.endsWith("})();"));
  const already = "return (async () => { await x(); })();";
  assertEquals(asyncBody(already), already);
});

Deno.test("findings: tool errors are harness, console errors stay product", () => {
  const tool = makeFinding(
    "explore",
    "action",
    '"x" did not complete',
    "visible bug",
    {
      error:
        "Marionette error (javascript error): SyntaxError: await is only valid in async functions",
    },
  );
  assertEquals(tool.category, "harness");
  const consoleErr = makeFinding(
    "explore",
    "console",
    "console error: TypeError: f is not a function",
    "visible bug",
  );
  assertEquals(consoleErr.category, "product");
  const layout = makeFinding(
    "monkey",
    "layout",
    "#urlbar drawn past the window",
    "visible bug",
  );
  assertEquals(categoryOf(layout), "product");
  const report = buildReport({
    run: "r",
    machine: { started: "", ended: "", seconds: 0, os: "test" },
    steps: [{ step: "explore", phase: "explore", journal: "done" }],
    results: {
      explore: {
        phase: "explore",
        ok: true,
        seconds: 1,
        findings: [tool, tool, layout],
        metrics: {},
      },
    },
    baseline: null,
    cleanup: null,
  });
  assertEquals(report.phases[0].findings, 1);
  assertEquals(report.phases[0].harness, 1);
  const md = renderReport(report);
  assert(md.includes("## Findings (1)"));
  assert(md.includes("## Harness errors (1)"));
  assert(!md.split("## Harness errors")[0].includes("did not complete"));
});

Deno.test("import: a never used profile is skipped, a used one is not", () => {
  // Edge as Windows installs it: no bookmark, no visit, its own extensions.
  assert(
    unusedProfile({
      bookmarks: 0,
      history: 0,
      tabs: null,
      extensions: 6,
      cookies: 0,
    }),
  );
  assert(unusedProfile({ bookmarks: null, history: null, tabs: null }));
  assert(!unusedProfile({ bookmarks: 1, history: 0, tabs: null }));
  assert(!unusedProfile({ bookmarks: 0, history: 3, tabs: null }));
  assert(!unusedProfile({ bookmarks: 0, history: 0, tabs: 2 }));
});
