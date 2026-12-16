// SPDX-License-Identifier: MPL-2.0
//
// Tests of the local What's new page logic (HuneWhatsNewCore.mjs, #182).

import { assert, assertEquals } from "@std/assert";
import {
  ENABLED_PREF,
  NOTES_PREF,
  parseStoredNotes,
  SEEN_PREF,
  whatsNewNotes,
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
  assertEquals(
    whatsNewNotes(JSON.stringify(NOTES), "1.0.2", "fr"),
    NOTES.notes.fr,
  );
  assertEquals(whatsNewNotes(JSON.stringify(NOTES), "1.0.1", "fr"), []);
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

Deno.test("what's new: hune.whatsNew.enabled is a documented pref the startup respects", async () => {
  assertEquals(ENABLED_PREF, "hune.whatsNew.enabled");
  const prefs = await Deno.readTextFile(
    new URL("./prefs/hune.js", import.meta.url),
  );
  assert(prefs.includes('pref("hune.whatsNew.enabled", true)'));
  const startup = await Deno.readTextFile(
    new URL("./chrome/modules/HuneWhatsNew.sys.mjs", import.meta.url),
  );
  assert(startup.includes("getBoolPref(ENABLED_PREF, true)"));
});

Deno.test("what's new: the notes are cleared at Continue, not when the page opens", async () => {
  const script = await Deno.readTextFile(
    new URL("./chrome/pages/whatsnew.js", import.meta.url),
  );
  const click = script.indexOf('addEventListener("click"');
  const clear = script.indexOf("clearUserPref");
  assert(click > 0 && clear > click);
  assertEquals(script.split("clearUserPref").length - 1, 1);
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
  assert(script.includes("whatsNewNotes(") && script.includes("clearUserPref"));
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
