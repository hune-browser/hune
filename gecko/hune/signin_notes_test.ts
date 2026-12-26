// SPDX-License-Identifier: MPL-2.0
//
// The sign-in notes and the ignored sites go with what the user clears
// (hune-modules/HuneSigninNotes.sys.mjs), with no window open.

import { assertEquals } from "@std/assert";
import { storageLeft } from "./chrome/modules/HuneClearedStorage.sys.mjs";
import {
  HuneSigninNotes,
  IGNORED_PREF,
  NOTES_PREF,
} from "./chrome/modules/HuneSigninNotes.sys.mjs";

Deno.test("cleared sites leave what a sleeping tab keeps for them, the others stay (#174)", () => {
  const kept = {
    "https://a.example:8080": { token: "1" },
    "https://www.a.example^userContextId=2": { token: "2" },
    "https://b.example": { token: "3" },
  };
  const only = (site: string) => (h: string) =>
    h === site || h.endsWith(`.${site}`);
  assertEquals(storageLeft(kept, only("a.example")), {
    "https://b.example": { token: "3" },
  });
  assertEquals(storageLeft(kept, () => true), null);
  assertEquals(storageLeft(kept, only("c.example")) === kept, true);
  assertEquals(storageLeft(undefined, () => true), undefined);
});

const NOTES = [
  { site: "a.example", space: "work", at: 1000 },
  { site: "b.example", space: "work", at: 2000 },
  { site: "127.0.0.1", space: "perso", at: 3000 },
];

/** The sites left in each list after `topic`, started with no window. */
function after(topic: string, data: string | null, offer = true) {
  const prefs = new Map<string, string>([
    [NOTES_PREF, JSON.stringify(NOTES)],
    [IGNORED_PREF, JSON.stringify(["a.example", "c.example"])],
  ]);
  const observers = new Map<string, typeof HuneSigninNotes>();
  (globalThis as unknown as { Services: unknown }).Services = {
    prefs: {
      getStringPref: (p: string, d: string) => prefs.get(p) ?? d,
      setStringPref: (p: string, v: string) => prefs.set(p, v),
      clearUserPref: (p: string) => prefs.delete(p),
      getBoolPref: () => offer,
      addObserver: (_p: string, o: typeof HuneSigninNotes) =>
        observers.set("nsPref:changed", o),
    },
    obs: {
      addObserver: (o: typeof HuneSigninNotes, t: string) =>
        observers.set(t, o),
    },
    eTLD: {
      getBaseDomainFromHost: (h: string) => {
        if (/^[\d.]+$/.test(h)) throw new Error("an address");
        return h.split(".").slice(-2).join(".");
      },
    },
  };
  HuneSigninNotes.startup();
  observers.get(topic)?.observe(null, topic, data);
  const read = (p: string) => JSON.parse(prefs.get(p) ?? "null");
  return {
    notes: read(NOTES_PREF)?.map((n: { site: string }) => n.site) ?? null,
    ignored: read(IGNORED_PREF),
  };
}

const ALL = ["a.example", "b.example", "127.0.0.1"];
const IGNORED = ["a.example", "c.example"];

Deno.test("sign-in notes: all history cleared leaves nothing in the profile", () => {
  assertEquals(after("browser:purge-session-history", null), {
    notes: null,
    ignored: null,
  });
});

Deno.test("sign-in notes: history cleared since a time (microseconds)", () => {
  assertEquals(after("browser:purge-session-history", "2000000"), {
    notes: ["a.example"],
    ignored: IGNORED,
  });
});

Deno.test("sign-in notes: a site forgotten goes from both lists", () => {
  assertEquals(
    after("browser:purge-session-history-for-domain", "www.a.example"),
    { notes: ["b.example", "127.0.0.1"], ignored: ["c.example"] },
  );
});

Deno.test("sign-in notes: site data cleared takes the notes only", () => {
  assertEquals(after("extension:purge-localStorage", null), {
    notes: null,
    ignored: IGNORED,
  });
  assertEquals(after("extension:purge-localStorage", "127.0.0.1"), {
    notes: ["a.example", "b.example"],
    ignored: IGNORED,
  });
});

Deno.test("sign-in notes: the offer turned off takes the notes", () => {
  assertEquals(after("nsPref:changed", null, false), {
    notes: null,
    ignored: IGNORED,
  });
  assertEquals(after("nsPref:changed", null).notes, ALL);
});

Deno.test("sign-in notes: the browser a form was sent from is known while the form is told, only then", () => {
  const seen: unknown[] = [];
  class LoginManagerParent {
    constructor(public browsingContext: unknown) {}
    receiveMessage(msg: { name: string }) {
      seen.push([msg.name, HuneSigninNotes.sender]);
      return msg.name;
    }
  }
  (globalThis as unknown as { ChromeUtils: unknown }).ChromeUtils = {
    importESModule: () => ({ LoginManagerParent }),
  };
  HuneSigninNotes.watchSender();
  const page = new LoginManagerParent({ top: { embedderElement: "tab" } });
  const gone = new LoginManagerParent(null);
  const sent = { name: "PasswordManager:onFormSubmit" };
  assertEquals(page.receiveMessage(sent), sent.name);
  assertEquals(HuneSigninNotes.sender, null);
  page.receiveMessage({ name: "PasswordManager:findLogins" });
  gone.receiveMessage(sent);
  assertEquals(seen, [
    [sent.name, "tab"],
    ["PasswordManager:findLogins", null],
    [sent.name, null],
  ]);
});

Deno.test("the file of an archived space holds no sessionStorage (#174)", async () => {
  // Not a plain import: this file's type check does not know Gecko's globals.
  const { toWorkspaceSnapshotTab } = await import(
    new URL(
      "../browser-features/chrome/common/workspaces/utils/workspace-snapshot.ts",
      import.meta.url,
    ).href
  );
  const state = {
    entries: [{ url: "https://a.example/", title: "A" }],
    index: 1,
    storage: { "https://a.example": { token: "secret" } },
  };
  const tab = {
    getAttribute: () => null,
    hasAttribute: (name: string) => name === "pending",
  };
  const got = toWorkspaceSnapshotTab(
    tab,
    state,
    { isWorkspaceID: () => true },
    false,
  );
  assertEquals(got.url, "https://a.example/");
  assertEquals(JSON.stringify(got).includes("secret"), false);
  assertEquals("storage" in state, true);
});
