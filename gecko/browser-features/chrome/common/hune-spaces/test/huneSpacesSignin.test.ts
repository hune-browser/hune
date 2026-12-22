// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  addNote,
  dropSince,
  dropSite,
  keepSpaces,
  MAX_NOTES,
  offerFor,
  type OfferInput,
  parseIgnored,
  parseNotes,
  setIgnored,
  spaceForContainer,
} from "../signin.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

const JARS: Record<string, number> = { perso: 0, work: 3, music: 4 };
const containerOf = (id: string) => id in JARS ? JARS[id] : null;

function input(over: Partial<OfferInput>): OfferInput {
  return {
    site: "comptoir.example",
    here: 0,
    notes: [{ site: "comptoir.example", space: "work", at: 10 }],
    containerOf,
    hasCookies: () => true,
    ignored: [],
    ...over,
  };
}

function testParse(): void {
  assertEquals(parseNotes("").length, 0, "empty");
  assertEquals(parseNotes("{").length, 0, "broken");
  assertEquals(parseNotes("{}").length, 0, "not a list");
  const notes = parseNotes(JSON.stringify([
    { site: "a.example", space: "s", at: 1, user: "someone" },
    { site: "", space: "s", at: 1 },
    { site: "b.example", space: "s", at: "1" },
  ]));
  assertEquals(notes.length, 1, "only valid notes");
  assertEquals(
    Object.keys(notes[0]).join(),
    "site,space,at",
    "nothing but site, space and time is kept",
  );
  assertEquals(parseIgnored('["a","a",3,""]').join(), "a", "ignored sites");
}

function testAdd(): void {
  let notes = addNote([], "a.example", "work", 1);
  notes = addNote(notes, "a.example", "work", 5);
  assertEquals(notes.length, 1, "one note per site and space");
  assertEquals(notes[0].at, 5, "the latest time");
  notes = addNote(notes, "a.example", "perso", 6);
  assertEquals(notes.length, 2, "another space, another note");
  let many = notes;
  for (let i = 0; i < MAX_NOTES + 20; i++) {
    many = addNote(many, `s${i}.example`, "work", 100 + i);
  }
  assertEquals(many.length, MAX_NOTES, "capped");
  assert(!many.some((n) => n.site === "a.example"), "the oldest go first");
}

function testDrop(): void {
  const notes = [
    { site: "a.example", space: "work", at: 1 },
    { site: "b.example", space: "gone", at: 2 },
    { site: "a.example", space: "perso", at: 3 },
  ];
  assertEquals(
    keepSpaces(notes, ["work", "perso"]).length,
    2,
    "a deleted space's notes go",
  );
  assertEquals(dropSite(notes, "a.example").length, 1, "a forgotten site");
  assertEquals(dropSince(notes, 2).length, 1, "history cleared since 2");
  assertEquals(setIgnored(["a"], "b", true).join(), "a,b", "ignore");
  assertEquals(setIgnored(["a", "b"], "a", false).join(), "b", "offer again");
}

function testOffer(): void {
  assertEquals(offerFor(input({})), "work", "signed in in Work, not here");
  assertEquals(
    offerFor(input({ here: 3 })),
    null,
    "the tab already uses Work's cookies",
  );
  assertEquals(
    offerFor(input({
      notes: [
        { site: "comptoir.example", space: "work", at: 10 },
        { site: "comptoir.example", space: "perso", at: 2 },
      ],
    })),
    null,
    "signed in here too: two accounts on purpose, never asked",
  );
  assertEquals(
    offerFor(input({ ignored: ["comptoir.example"] })),
    null,
    "don't offer for this site",
  );
  assertEquals(
    offerFor(input({ hasCookies: () => false })),
    null,
    "signed out since: the cookies are gone",
  );
  assertEquals(
    offerFor(input({ site: "autre.example" })),
    null,
    "another site",
  );
  assertEquals(
    offerFor(input({
      notes: [{ site: "comptoir.example", space: "deleted", at: 10 }],
    })),
    null,
    "a space deleted since",
  );
  assertEquals(
    offerFor(input({
      notes: [
        { site: "comptoir.example", space: "work", at: 10 },
        { site: "comptoir.example", space: "music", at: 20 },
      ],
      hasCookies: (c) => c === 3,
    })),
    "work",
    "the latest space that still has the site's cookies",
  );
}

function testSpaceFor(): void {
  const order = ["perso", "work", "music"];
  assertEquals(
    spaceForContainer(3, "work", order, containerOf),
    "work",
    "the tab's own space",
  );
  assertEquals(
    spaceForContainer(3, "perso", order, containerOf),
    "work",
    "a tab of Perso still in Work's cookies: noted for Work",
  );
  assertEquals(
    spaceForContainer(3, null, order, containerOf),
    "work",
    "a sign-in window",
  );
  assertEquals(
    spaceForContainer(9, null, order, containerOf),
    null,
    "no space uses that jar",
  );
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "parse notes", fn: testParse },
    { name: "add a note", fn: testAdd },
    { name: "drop notes", fn: testDrop },
    { name: "offer", fn: testOffer },
    { name: "space of a cookie jar", fn: testSpaceFor },
  ];
  await runTests("huneSpacesSignin.test.ts", tests);
}
