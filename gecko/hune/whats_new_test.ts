// SPDX-License-Identifier: MPL-2.0
//
// Tests of the local What's new page logic (HuneWhatsNewCore.mjs, #182).

import { assert, assertEquals } from "@std/assert";
import {
  savedNotesFor,
  validChanges,
  validNotes,
} from "./chrome/modules/HuneUpdateCore.mjs";
import {
  ENABLED_PREF,
  NOTES_PREF,
  parseStoredNotes,
  SEEN_PREF,
  whatsNewPage,
  whatsNewPlan,
} from "./chrome/modules/HuneWhatsNewCore.mjs";

const NOTES = {
  version: "1.0.2",
  notes: {
    en: ["Faster start", "Window icons fixed"],
    fr: ["Démarrage plus rapide", "Icônes de fenêtre corrigées"],
  },
};

Deno.test("what's new: a fresh profile records its version without a page", () => {
  const plan = whatsNewPlan({
    version: "1.0.1",
    seenVersion: "",
    storedText: "",
  });
  assertEquals(plan.show, false);
  assertEquals(plan.seenVersion, "1.0.1");
  assertEquals(plan.updateSeen, true);
  assertEquals(plan.notes, []);
});

Deno.test("what's new: the next launch of the same version shows nothing", () => {
  const plan = whatsNewPlan({
    version: "1.0.1",
    seenVersion: "1.0.1",
    storedText: JSON.stringify(NOTES),
  });
  assertEquals(plan.show, false);
  assertEquals(plan.updateSeen, false);
  assertEquals(plan.notes, []);
});

Deno.test("what's new: an update shows the stored signed notes once", () => {
  const plan = whatsNewPlan({
    version: "1.0.2",
    seenVersion: "1.0.1",
    storedText: JSON.stringify(NOTES),
    locale: "fr-FR",
  });
  assertEquals(plan.show, true);
  assertEquals(plan.seenVersion, "1.0.2");
  assertEquals(plan.notes, NOTES.notes.fr);
  assertEquals(plan.clearNotes, true);
  // English fallback for a language without its own lines.
  assertEquals(
    whatsNewPlan({
      version: "1.0.2",
      seenVersion: "1.0.1",
      storedText: JSON.stringify(NOTES),
      locale: "de",
    }).notes,
    NOTES.notes.en,
  );
});

Deno.test("what's new: an update without matching notes still opens the page", () => {
  for (
    const storedText of [
      "",
      "not json",
      JSON.stringify({ version: "1.0.1", notes: NOTES.notes }),
      JSON.stringify({ version: "1.0.2" }),
    ]
  ) {
    const plan = whatsNewPlan({
      version: "1.0.2",
      seenVersion: "1.0.1",
      storedText,
    });
    assertEquals(plan.show, true, storedText);
    assertEquals(plan.notes, [], storedText);
  }
});

Deno.test("what's new: a downgrade does not show the page", () => {
  const plan = whatsNewPlan({
    version: "1.0.1",
    seenVersion: "1.0.2",
    storedText: JSON.stringify(NOTES),
  });
  assertEquals(plan.show, false);
  assertEquals(plan.seenVersion, "1.0.1");
  assertEquals(plan.updateSeen, true);
  assertEquals(plan.clearNotes, true);
});

Deno.test("what's new: stored notes are validated", () => {
  assertEquals(parseStoredNotes(""), null);
  assertEquals(parseStoredNotes("{"), null);
  assertEquals(parseStoredNotes("[]"), null);
  assertEquals(parseStoredNotes(JSON.stringify({ notes: NOTES.notes })), null);
  assertEquals(
    parseStoredNotes(
      JSON.stringify({ version: "1.0.2", notes: { fr: ["x"] } }),
    ),
    null,
    "notes without English are refused",
  );
  assertEquals(parseStoredNotes(JSON.stringify(NOTES)), NOTES);
});

Deno.test("what's new: an unreadable seenVersion is repaired, no page, no throw", () => {
  const plan = whatsNewPlan({
    version: "1.0.2",
    seenVersion: "not a version",
    storedText: JSON.stringify(NOTES),
  });
  assertEquals(plan.show, false);
  assertEquals(plan.updateSeen, true);
  assertEquals(plan.seenVersion, "1.0.2");
  assertEquals(plan.clearNotes, true);
});

Deno.test("what's new: turned off, nothing opens, the version is recorded, the notes go", () => {
  const plan = whatsNewPlan({
    enabled: false,
    version: "1.0.2",
    seenVersion: "1.0.1",
    storedText: JSON.stringify(NOTES),
  });
  assertEquals(plan.show, false);
  assertEquals(plan.updateSeen, true);
  assertEquals(plan.seenVersion, "1.0.2");
  assertEquals(plan.clearNotes, true);
  assertEquals(plan.notes, []);
  const on = whatsNewPlan({
    version: "1.0.2",
    seenVersion: "1.0.1",
    storedText: JSON.stringify(NOTES),
  });
  assertEquals(on.show, true);
});

Deno.test("what's new: the switch is a documented pref the startup and the updater pass on", async () => {
  assertEquals(ENABLED_PREF, "hune.whatsNew.enabled");
  const read = (f: string) => Deno.readTextFile(new URL(f, import.meta.url));
  assert((await read("./prefs/hune.js")).includes(
    'pref("hune.whatsNew.enabled", true)',
  ));
  assert((await read("./chrome/modules/HuneWhatsNew.sys.mjs")).includes(
    "const enabled = Services.prefs.getBoolPref(ENABLED_PREF, true)",
  ));
  assert((await read("./chrome/modules/HuneUpdate.sys.mjs")).includes(
    "getBoolPref(PREF_WHATS_NEW, true)",
  ));
});

Deno.test("what's new: the page, route, manifest and prefs are wired", async () => {
  assertEquals(SEEN_PREF, "hune.whatsNew.seenVersion");
  assertEquals(NOTES_PREF, "hune.update.notes");
  const manifest = await Deno.readTextFile(
    new URL("./chrome/hune.manifest", import.meta.url),
  );
  assert(manifest.includes("HuneWhatsNew.sys.mjs HuneWhatsNew.startup"));
  const page = await Deno.readTextFile(
    new URL("./chrome/pages/whatsnew.html", import.meta.url),
  );
  assert(page.includes("whatsnew.js") && page.includes("whatsnew.css"));
  const script = await Deno.readTextFile(
    new URL("./chrome/pages/whatsnew.js", import.meta.url),
  );
  assert(script.includes("whatsNewPage("));
  const routes = await Deno.readTextFile(
    new URL(
      "../browser-features/chrome/common/hune-pages/url.ts",
      import.meta.url,
    ),
  );
  assert(routes.includes('about: "about:whatsnew"'));
  const prefs = await Deno.readTextFile(
    new URL("./prefs/hune.js", import.meta.url),
  );
  assert(prefs.includes('pref("hune.whatsNew.seenVersion", "")'));
  assert(prefs.includes('pref("hune.update.notes", "")'));
});

const LINKS = {
  release: "https://github.com/hune-browser/hune/releases/tag/v1.0.2",
  run: "https://github.com/hune-browser/hune/actions/runs/123456",
  compare: "https://github.com/hune-browser/hune/compare/v1.0.1...v1.0.2",
};
const CHANGES = {
  links: LINKS,
  lines: {
    en: [
      { type: "fixed", text: "A tab in a folder closes", issue: 217 },
      { type: "security", text: "A signed fix" },
      { type: "added", text: "A new page", issue: 186 },
      { type: "fixed", text: "Another fix" },
    ],
    fr: [{ type: "added", text: "Une page" }],
  },
};

Deno.test("release page: typed lines are grouped in the page's order, with the signed links", () => {
  const page = whatsNewPage(
    JSON.stringify({
      version: "1.0.2",
      date: "2026-12-17T10:00:00.000Z",
      notes: { en: ["short"] },
      changes: CHANGES,
    }),
    "1.0.2",
    "en-US",
  );
  assertEquals(page.groups.map((g) => g.type), ["security", "fixed", "added"]);
  assertEquals(page.groups[1].lines.map((l) => l.issue), [217, undefined]);
  assertEquals(page.count, 4);
  assertEquals(page.links, LINKS);
  assertEquals(page.repo, "https://github.com/hune-browser/hune");
  assertEquals(page.date, "2026-12-17T10:00:00.000Z");
  assertEquals(
    whatsNewPage(
      JSON.stringify({ version: "1.0.2", changes: CHANGES }),
      "1.0.2",
      "fr",
    )
      .groups.map((g) => g.lines[0].text),
    ["Une page"],
  );
});

Deno.test("release page: old plain string notes show as Changed", () => {
  const page = whatsNewPage(JSON.stringify(NOTES), "1.0.2", "fr-FR");
  assertEquals(page.groups, [{
    type: "changed",
    lines: NOTES.notes.fr.map((text) => ({ type: "changed", text })),
  }]);
  assertEquals(page.links, {});
  assertEquals(page.repo, "https://github.com/hune-browser/hune");
});

Deno.test("release page: the notes built into the build fill in when none were saved", () => {
  const embedded = {
    version: "1.0.2",
    date: "2026-12-17T00:00:00.000Z",
    changes: { links: { release: LINKS.release }, lines: CHANGES.lines },
  };
  const none = whatsNewPage("", "1.0.2", "en", embedded);
  assertEquals(none.count, 4);
  assertEquals(none.links, { release: LINKS.release });
  // The saved signed ones win and add the run link.
  const saved = whatsNewPage(
    JSON.stringify({ version: "1.0.2", changes: CHANGES }),
    "1.0.2",
    "en",
    embedded,
  );
  assertEquals(saved.links, LINKS);
  // Notes of another version are never shown.
  assertEquals(whatsNewPage("", "1.0.3", "en", embedded).count, 0);
  assertEquals(
    whatsNewPage(
      JSON.stringify({ version: "1.0.1", changes: CHANGES }),
      "1.0.2",
    )
      .count,
    0,
  );
});

Deno.test("release page: a stored object with changes nobody signed for is not read", () => {
  const bad = {
    version: "1.0.2",
    changes: { links: { release: "https://evil.example/x" } },
  };
  assertEquals(parseStoredNotes(JSON.stringify(bad)), null);
  assertEquals(whatsNewPage(JSON.stringify(bad), "1.0.2").count, 0);
});

Deno.test("release page: the page draws rows, three links, the date and the report sentence", async () => {
  const script = await Deno.readTextFile(
    new URL("./chrome/pages/whatsnew.js", import.meta.url),
  );
  for (
    const s of [
      "GitHub Release",
      "Workflow run",
      "Compare changes",
      "If you encounter any issues, please report them on {link}.",
      "the Report a problem page",
      "about:hune-feedback",
    ]
  ) assert(script.includes(s), s);
  // No Continue button: the page is the list, nothing to clear or leave.
  assert(!script.includes("wn-continue") && !script.includes("clearUserPref"));
});

Deno.test("release page: the build's own notes are valid, and are the lines of docs/notes-<version>.md", async () => {
  const { RELEASE_NOTES } = await import(
    "./chrome/modules/HuneReleaseNotes.mjs"
  );
  assert(validChanges(RELEASE_NOTES.changes));
  // A release with lines has its notes file: a missing one is a failure.
  if (!RELEASE_NOTES.changes.lines) return;
  const message = await Deno.readTextFile(
    new URL(`../docs/notes-${RELEASE_NOTES.version}.md`, import.meta.url),
  );
  const { releaseNotesFromTag } = await import("./release.ts");
  const { notes, changes } = releaseNotesFromTag(message);
  assertEquals(RELEASE_NOTES.notes, notes);
  assertEquals(RELEASE_NOTES.changes.lines, changes?.lines);
});

Deno.test("release page: an older profile with no seenVersion (updated from a build before the page) opens it once with the build's notes; a fresh one never", () => {
  const base = { version: "1.0.2", seenVersion: "", storedText: "" };
  const updated = whatsNewPlan({
    ...base,
    existingProfile: true,
    buildNotes: true,
  });
  assertEquals(updated.show, true);
  assertEquals(updated.seenVersion, "1.0.2");
  assertEquals(updated.updateSeen, true);
  assertEquals(whatsNewPlan({ ...base, buildNotes: true }).show, false);
  assertEquals(whatsNewPlan({ ...base, existingProfile: true }).show, false);
  assertEquals(
    whatsNewPlan({
      ...base,
      existingProfile: true,
      buildNotes: true,
      enabled: false,
    }).show,
    false,
  );
});

const UI_LOCALES = [
  "ar",
  "de",
  "en",
  "es",
  "fr",
  "hi",
  "it",
  "ja",
  "ko",
  "pt",
  "ru",
  "zh",
];

Deno.test("release page: the build's notes cover every interface language, with the same lines in each", async () => {
  const { RELEASE_NOTES } = await import(
    "./chrome/modules/HuneReleaseNotes.mjs"
  );
  const lines: Record<string, { type: string; issue?: number }[]> =
    RELEASE_NOTES.changes.lines;
  assertEquals(Object.keys(lines).sort(), UI_LOCALES);
  for (const lang of UI_LOCALES) {
    assertEquals(
      lines[lang].map((l) => `${l.type}#${l.issue}`),
      lines.en.map((l) => `${l.type}#${l.issue}`),
      lang,
    );
  }
});

Deno.test("release page: every locale tag picks its own language, English otherwise", async () => {
  const { RELEASE_NOTES } = await import(
    "./chrome/modules/HuneReleaseNotes.mjs"
  );
  const text = (locale: string) =>
    whatsNewPage("", RELEASE_NOTES.version, locale, RELEASE_NOTES).groups[0]
      .lines[0].text;
  const lines = RELEASE_NOTES.changes.lines;
  const first = (lang: string) =>
    whatsNewPage("", RELEASE_NOTES.version, lang, RELEASE_NOTES).groups.flatMap(
      (g) => g.lines,
    )[0].text;
  for (const lang of UI_LOCALES) assert(first(lang), lang);
  assertEquals(text("pt-BR"), text("pt"));
  assertEquals(text("zh-CN"), text("zh"));
  assertEquals(text("zh-TW"), text("zh"));
  assertEquals(text("de-AT"), text("de"));
  assertEquals(text("nl"), text("en"));
  assert(text("ja") !== text("en") && lines.ja.length === lines.en.length);
});

Deno.test("release update: the saved notes keep English and the user's language only, and stay valid and small", async () => {
  const { RELEASE_NOTES } = await import(
    "./chrome/modules/HuneReleaseNotes.mjs"
  );
  type Lines = Record<string, { text: string }[]>;
  const all: Lines = RELEASE_NOTES.changes.lines;
  const body = {
    version: RELEASE_NOTES.version,
    notes: RELEASE_NOTES.notes,
    changes: RELEASE_NOTES.changes,
    date: RELEASE_NOTES.date,
  };
  const full = JSON.stringify(body).length;
  for (const locale of ["en", "en-US", "fr", "pt-BR", "zh-CN", "ar", "nl"]) {
    const saved = savedNotesFor(body, locale);
    const lang = locale.split("-")[0];
    const wanted = lang === "en" || !(lang in all) ? ["en"] : ["en", lang];
    assertEquals(Object.keys(saved.changes?.lines ?? {}).sort(), wanted.sort());
    assert(validChanges(saved.changes), locale);
    // The plain notes are only for a manifest with no typed lines.
    assertEquals(saved.notes, undefined);
    assertEquals(saved.changes?.links, body.changes.links);
    const text = JSON.stringify({
      version: body.version,
      ...saved,
      date: body.date,
    });
    assert(text.length < full / 3, `${locale}: ${text.length} of ${full}`);
    const page = whatsNewPage(text, body.version, locale);
    assertEquals(page.count, all.en.length);
    assertEquals(
      page.groups.flatMap((g) => g.lines).map((l) => l.text).sort(),
      all[lang in all ? lang : "en"].map((l) => l.text).sort(),
    );
  }
  // A manifest with plain notes only keeps those two languages.
  const plain = savedNotesFor({
    notes: { en: ["a"], fr: ["b"], de: ["c"] },
  }, "fr-FR");
  assertEquals(plain, { notes: { en: ["a"], fr: ["b"] } });
  assert(validNotes(plain.notes));
});

Deno.test("what's new: the version the updater restarted into opens the page, whatever the profile (#252)", () => {
  const plan = whatsNewPlan({
    version: "1.0.3",
    pendingVersion: "1.0.3",
    seenVersion: "",
    existingProfile: false,
    buildNotes: false,
  });
  assertEquals(plan.show, true);
  assertEquals(plan.seenVersion, "1.0.3");
  // Already seen: once only. A pending version for another build: ignored.
  assertEquals(
    whatsNewPlan({
      version: "1.0.3",
      pendingVersion: "1.0.3",
      seenVersion: "1.0.3",
    }).show,
    false,
  );
  assertEquals(
    whatsNewPlan({ version: "1.0.2", pendingVersion: "1.0.3", seenVersion: "" })
      .show,
    false,
  );
  // The off switch wins and still records the version.
  const off = whatsNewPlan({
    version: "1.0.3",
    pendingVersion: "1.0.3",
    seenVersion: "1.0.2",
    enabled: false,
  });
  assertEquals([off.show, off.updateSeen, off.seenVersion], [
    false,
    true,
    "1.0.3",
  ]);
});

Deno.test("what's new: the updater writes the pending version and the startup logs its decision (#252)", async () => {
  const read = (f: string) => Deno.readTextFile(new URL(f, import.meta.url));
  assert((await read("./chrome/modules/HuneUpdate.sys.mjs")).includes(
    'setStringPref("hune.update.pendingWhatsNew", state.version)',
  ));
  assert((await read("./chrome/modules/HuneWhatsNew.sys.mjs")).includes(
    "decision:",
  ));
  assert((await read("./prefs/hune.js")).includes(
    'pref("hune.update.pendingWhatsNew", "")',
  ));
});

Deno.test("what's new: startup() emits one decision line with its inputs (#252)", async () => {
  const src = (await Deno.readTextFile(
    new URL("./chrome/modules/HuneWhatsNew.sys.mjs", import.meta.url),
  ))
    .replace(
      /^import[\s\S]*?from "resource:\/\/hune-modules\/HuneBuild\.mjs";/m,
      'const VERSION = "1.0.3";',
    )
    .replace(
      /^import \{[\s\S]*?\} from "resource:\/\/hune-modules\/HuneWhatsNewCore\.mjs";/m,
      `const ENABLED_PREF = "e", NOTES_PREF = "n", SEEN_PREF = "s";
const whatsNewPlan = (a) => ({ show: false, updateSeen: false, seenVersion: a.seenVersion });`,
    );
  const prefs: Record<string, string | boolean> = {
    s: "1.0.2",
    "hune.update.pendingWhatsNew": "1.0.3",
  };
  const g = globalThis as Record<string, unknown>;
  const logged: string[] = [];
  const realInfo = console.info;
  g.Services = {
    prefs: {
      getStringPref: (k: string, d: string) => (prefs[k] as string) ?? d,
      getBoolPref: (_k: string, d: boolean) => d,
      setStringPref: () => {},
      clearUserPref: (k: string) => {
        delete prefs[k];
      },
      prefHasUserValue: () => false,
    },
    locale: { appLocaleAsBCP47: "fr" },
  };
  g.ChromeUtils = {
    importESModule: () => {
      throw new Error("no module");
    },
  };
  console.info = (m: string) => logged.push(m);
  try {
    const mod = await import(
      "data:text/javascript;base64," +
        btoa(unescape(encodeURIComponent(src)))
    );
    await mod.HuneWhatsNew.startup();
  } finally {
    console.info = realInfo;
    delete g.Services;
    delete g.ChromeUtils;
  }
  const lines = logged.filter((l) => l.includes("decision:"));
  assertEquals(lines.length, 1, logged.join("\n"));
  const json = JSON.parse(lines[0].slice(lines[0].indexOf("decision:") + 9));
  assertEquals(
    [json.seen, json.version, json.pending, json.enabled, json.show],
    ["1.0.2", "1.0.3", "1.0.3", true, false],
  );
  assertEquals(prefs["hune.update.pendingWhatsNew"], undefined);
});
