// SPDX-License-Identifier: MPL-2.0
//
// Windows sign-in before a password is shown, copied, edited or exported
// (hune/chrome/pages/passwords.js and library-core.js). The page runs here
// with the browser's objects replaced by stubs; the Windows prompt is
// replaced by the test pref "hune.test.reauth" ("allow" or "deny"), which
// only a build packaged with --test-page honours.
//
//   deno test -A hune/passwords_test.ts

import { assertEquals, assertStringIncludes } from "@std/assert";
import * as path from "@std/path";
import { applyChrome } from "./apply.ts";

const pagesDir = path.join(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "chrome",
  "pages",
);
new Function(Deno.readTextFileSync(path.join(pagesDir, "library-core.js")))();

interface Reauth {
  ensure(): Promise<boolean>;
  forget(): void;
}
interface Core {
  createReauth(o: {
    authenticate: () => Promise<unknown>;
    now?: () => number;
    ttlMs?: number;
    onExpire?: () => void;
    setTimer?: (f: () => void, ms: number) => number;
    clearTimer?: (id: number) => void;
  }): Reauth;
  scheduleClipboardClear(
    text: string,
    o: {
      read: () => string;
      clear: () => void;
      setTimer: (f: () => void, ms: number) => number;
      clearTimer?: (id: number) => void;
    },
  ): { flush(): void };
}
const core =
  (globalThis as unknown as { HuneLibraryCore: Core }).HuneLibraryCore;
const realSetTimeout = globalThis.setTimeout;
const tick = () => new Promise<void>((r) => realSetTimeout(r, 10));

Deno.test("CA-01 : a refused or failed sign-in refuses, a success lasts five minutes", async () => {
  let clock = 0;
  let asked = 0;
  let answer: unknown = false;
  const auth = core.createReauth({
    authenticate: () => {
      asked++;
      if (answer instanceof Error) return Promise.reject(answer);
      return Promise.resolve(answer);
    },
    now: () => clock,
  });
  assertEquals(await auth.ensure(), false, "refused");
  answer = new Error("cancelled");
  assertEquals(await auth.ensure(), false, "a throw refuses");
  answer = "yes";
  assertEquals(await auth.ensure(), false, "only true counts");
  answer = true;
  assertEquals(await auth.ensure(), true);
  const before = asked;
  clock = 4 * 60 * 1000;
  assertEquals(await auth.ensure(), true);
  assertEquals(asked, before, "still valid after 4 minutes: no new prompt");
  clock = 5 * 60 * 1000 + 1;
  assertEquals(await auth.ensure(), true);
  assertEquals(asked, before + 1, "asked again after 5 minutes");
  auth.forget();
  await auth.ensure();
  assertEquals(asked, before + 2, "forget asks again");
});

Deno.test("CA-01 : the sign-in lapses after five minutes and says so", async () => {
  const timers: Array<{ f: () => void; ms: number }> = [];
  let expired = 0;
  const auth = core.createReauth({
    authenticate: () => Promise.resolve(true),
    onExpire: () => expired++,
    setTimer: (f, ms) => timers.push({ f, ms }),
    clearTimer: () => {},
  });
  await auth.ensure();
  assertEquals(timers.at(-1)!.ms, 5 * 60 * 1000);
  timers.at(-1)!.f();
  assertEquals(expired, 1);
});

Deno.test("CA-01 : the clipboard clear removes only the copied password", () => {
  let board = "something else the user copied since";
  let cleared = 0;
  const schedule = (text: string) => {
    let fire = () => {};
    let delay = 0;
    const job = core.scheduleClipboardClear(text, {
      read: () => board,
      clear: () => {
        cleared++;
        board = "";
      },
      setTimer: (f, ms) => {
        fire = f;
        delay = ms;
        return 1;
      },
      clearTimer: () => {},
    });
    assertEquals(delay, 30000);
    return { fire, job };
  };
  schedule("s3cret").fire();
  assertEquals(cleared, 0, "another text stays");
  assertEquals(board, "something else the user copied since");
  board = "s3cret";
  schedule("s3cret").fire();
  assertEquals(cleared, 1, "the password goes");
  assertEquals(board, "");
  board = "s3cret";
  const early = schedule("s3cret");
  early.job.flush();
  assertEquals(board, "", "closing the page clears it at once");
  board = "other";
  early.fire();
  early.job.flush();
  assertEquals(board, "other", "a copy is cleared only once");
  let boom = 0;
  let fire = () => {};
  core.scheduleClipboardClear("s3cret", {
    read: () => {
      throw new Error("unreadable");
    },
    clear: () => boom++,
    setTimer: (f) => {
      fire = f;
      return 1;
    },
  });
  fire();
  assertEquals(boom, 0, "an unreadable clipboard is left alone");
});

type Observe = (subject: unknown, topic: string) => unknown;

class FakeEl {
  textContent = "";
  value = "";
  hidden = false;
  tabIndex = 0;
  classList = { toggle() {}, add() {} };
  handlers: Record<string, (e?: unknown) => unknown> = {};
  append(..._: unknown[]) {}
  setAttribute() {}
  remove() {}
  focus() {}
  querySelector() {
    return new FakeEl();
  }
  addEventListener(type: string, f: (e?: unknown) => unknown) {
    this.handlers[type] = f;
  }
}

async function runPage(
  stub: "allow" | "deny" | "",
  source?: string,
  // What Gecko's Windows prompt resolves to: [confirmed, no password, …].
  windows: boolean[] = [false, false],
  primary = false,
  os = "WINNT",
  // Whether the user types the primary password, or cancels its prompt.
  typed = true,
) {
  const log = {
    copied: [] as string[],
    exported: 0,
    toasts: [] as string[],
    flashed: [] as unknown[],
    board: "",
    prompts: 0,
    primaryPrompts: 0,
    removed: [] as string[],
    modified: [] as string[],
  };
  const buttons = new Map<string, () => unknown>();
  const items = new Map<string, FakeEl>();
  const all: FakeEl[] = [];
  const made = (e: FakeEl) => (all.push(e), e);
  const timers: Array<{ f: () => void; ms: number }> = [];
  const events = new Map<string, () => unknown>();
  const topics = new Map<string, () => unknown>();
  const g = globalThis as Record<string, unknown>;
  const saved: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => {
    saved[k] = g[k];
    g[k] = v;
  };
  const login = {
    guid: "g1",
    origin: "https://example.org",
    httpRealm: null,
    username: "me",
    password: "s3cret",
    timeCreated: 0,
    timeLastUsed: 0,
  };
  set("HuneLibrary", {
    t: (s: string) => s,
    el: (_tag: string, _cls: string, text = "") => {
      const e = made(new FakeEl());
      e.textContent = text;
      items.set(text, e);
      return e;
    },
    ibtn: (
      _n: string,
      label: string,
      fn: (e?: unknown, b?: unknown) => unknown,
    ) => {
      buttons.set(label, fn);
      return made(new FakeEl());
    },
    icon: () => new FakeEl(),
    favicon: () => new FakeEl(),
    pageHead: () => ({ head: new FakeEl() }),
    searchField: () => ({ field: new FakeEl() }),
    open: () => {},
    pickFile: () => Promise.resolve("C:\\x.csv"),
    toast: (s: string) => log.toasts.push(s),
    flashCheck: (b: unknown) => log.flashed.push(b),
    chromeWindow: () => ({}),
  });
  set("HuneLibraryCore", core);
  set("HuneI18n", { lang: "en" });
  set("HunePrimaryPassword", { isSet: () => primary, ask: () => {} });
  set("document", {
    getElementById: () => new FakeEl(),
    createElement: () => made(new FakeEl()),
  });
  set("addEventListener", (type: string, f: () => unknown) => {
    events.set(type, f);
  });
  set("setTimeout", (f: () => void, ms: number) => timers.push({ f, ms }));
  set("clearTimeout", () => {});
  set("confirm", () => true);
  set("window", {});
  set("Ci", {
    nsIClipboardHelper: { Sensitive: 1 },
    nsITransferable: {},
    nsISupportsString: {},
    nsIClipboard: { kGlobalClipboard: 0 },
    nsIOSReauthenticator: {},
  });
  const token = {
    hasPassword: primary,
    isLoggedIn: true,
    logout() {
      this.isLoggedIn = false;
      return Promise.resolve();
    },
    login() {
      log.primaryPrompts++;
      if (!typed) return Promise.reject(new Error("cancelled"));
      this.isLoggedIn = true;
      return Promise.resolve();
    },
  };
  set("Cc", {
    "@mozilla.org/security/internalkeytoken;1": { createInstance: () => token },
    "@mozilla.org/security/osreauthenticator;1": {
      getService: () => ({
        asyncReauthenticateUser: () => {
          log.prompts++;
          return Promise.resolve(windows);
        },
      }),
    },
    "@mozilla.org/widget/clipboardhelper;1": {
      getService: () => ({
        copyString: (s: string) => {
          log.copied.push(s);
          log.board = s;
        },
      }),
    },
    "@mozilla.org/widget/transferable;1": {
      createInstance: () => ({
        init() {},
        addDataFlavor() {},
        getTransferData: (_f: string, data: { value?: unknown }) => {
          data.value = { QueryInterface: () => ({ data: log.board }) };
        },
      }),
    },
  });
  set("ChromeUtils", {
    importESModule: () => ({
      LoginExport: {
        exportAsCSV: () => {
          log.exported++;
          return Promise.resolve();
        },
      },
    }),
  });
  set("Services", {
    appinfo: { OS: os },
    prefs: {
      getStringPref: (k: string, d: string) =>
        k === "hune.test.reauth" ? stub : d,
      getBoolPref: (_k: string, d: boolean) => d,
    },
    clipboard: {
      getData() {},
      emptyClipboard: () => {
        log.board = "";
      },
    },
    // Only what Firefox 162's LoginManager.sys.mjs has: removeLogin and
    // modifyLogin are gone.
    logins: {
      getAllLogins: () => Promise.resolve([login]),
      searchLoginsAsync: ({ guid }: { guid: string }) =>
        Promise.resolve(
          guid === login.guid
            ? [{ ...login, clone: () => ({ ...login }) }]
            : [],
        ),
      removeLoginAsync: (l: { guid: string }) => {
        log.removed.push(l.guid);
        return Promise.resolve();
      },
      modifyLoginAsync: (_old: unknown, next: { password: string }) => {
        log.modified.push(next.password);
        return Promise.resolve();
      },
    },
    obs: {
      addObserver: (o: { observe: Observe }, topic: string) => {
        topics.set(topic, () => o.observe(null, topic));
      },
      removeObserver() {},
    },
  });
  const src = (source ??
    Deno.readTextFileSync(path.join(pagesDir, "passwords.js")))
    .replace("(async () => {", "return (async () => {");
  await new Function(src)();
  return {
    buttons,
    items,
    log,
    all,
    timers,
    events,
    topics,
    restore: () => {
      for (const [k, v] of Object.entries(saved)) g[k] = v;
    },
  };
}

const plain = (all: FakeEl[]) =>
  all.filter((e) => e.textContent === "s3cret" || e.value === "s3cret");

Deno.test("CA-01 : passwords page, sign-in refused: reveal, copy, edit and export do nothing", async () => {
  const page = await runPage("deny");
  try {
    await page.buttons.get("Show")!();
    await page.buttons.get("Copy the password")!();
    await page.buttons.get("Edit")!();
    await page.items.get("Export to a CSV file…")!.handlers.click?.();
    await tick();
    assertEquals(page.log.copied, [], "nothing copied");
    assertEquals(page.log.exported, 0, "nothing exported");
    assertEquals(
      plain(page.all).length,
      0,
      "the password appears nowhere, neither revealed nor in an edit field",
    );
    assertEquals(
      page.buttons.has("Show"),
      true,
      "still the read-only view: no edit form was drawn",
    );
    assertEquals(
      page.log.toasts.filter((t) => t.startsWith("Passwords stay hidden"))
        .length,
      4,
      "each of the four asked, each refused",
    );
  } finally {
    page.restore();
  }
});

Deno.test("CA-01 : passwords page, sign-in accepted: reveal, copy, edit and export go through", async () => {
  const page = await runPage("allow");
  try {
    await page.buttons.get("Show")!();
    assertEquals(plain(page.all).length, 1, "revealed after sign-in");
    await page.buttons.get("Copy the password")!();
    await page.items.get("Export to a CSV file…")!.handlers.click?.();
    await tick();
    assertEquals(page.log.copied, ["s3cret"]);
    assertEquals(page.log.exported, 1);
  } finally {
    page.restore();
  }
});

/** Reveals, copies and exports, with no test stub in the way. */
async function useSecrets(os: string, primary: boolean, typed = true) {
  const page = await runPage("", undefined, [false, false], primary, os, typed);
  try {
    await page.buttons.get("Show")!();
    const shown = plain(page.all).length;
    await page.buttons.get("Copy the password")!();
    await page.buttons.get("Edit")!();
    await page.items.get("Export to a CSV file…")!.handlers.click?.();
    await tick();
    return {
      shown,
      anywhere: plain(page.all).length,
      copied: page.log.copied,
      exported: page.log.exported,
      system: page.log.prompts,
      primary: page.log.primaryPrompts,
    };
  } finally {
    page.restore();
  }
}

Deno.test("#155 Linux without a primary password: no system sign-in, the password is used", async () => {
  const r = await useSecrets("Linux", false);
  assertEquals([r.shown, r.copied, r.exported], [1, ["s3cret"], 1]);
  assertEquals([r.system, r.primary], [0, 0]);
});

Deno.test("#155 Linux with a primary password: it is asked first", async () => {
  const r = await useSecrets("Linux", true);
  assertEquals([r.shown, r.copied, r.exported], [1, ["s3cret"], 1]);
  // Once: the five minutes of a sign-in hold as elsewhere.
  assertEquals([r.system, r.primary], [0, 1]);
});

Deno.test("#155 Linux, primary password refused: nothing is shown, copied or exported", async () => {
  const page = await runPage(
    "",
    undefined,
    [false, false],
    true,
    "Linux",
    false,
  );
  try {
    await page.buttons.get("Show")!();
    await page.items.get("Export to a CSV file…")!.handlers.click?.();
    await tick();
    assertEquals(page.log.primaryPrompts, 2, "asked each time");
    assertEquals(plain(page.all).length, 0);
    assertEquals(page.log.copied, []);
    assertEquals(page.log.exported, 0);
    assertEquals(page.items.has("Your passwords are locked"), true);
  } finally {
    page.restore();
  }
});

Deno.test("#155 Windows and macOS refused: no fallback, with or without a primary password", async () => {
  for (const os of ["WINNT", "Darwin"]) {
    for (const primary of [false, true]) {
      const r = await useSecrets(os, primary);
      assertEquals([r.anywhere, r.copied, r.exported], [0, [], 0], os);
      assertEquals([r.system, r.primary], [4, 0], os);
    }
  }
});

Deno.test("UX 06-3 : a copy shows its check on the button, not a note at the bottom", async () => {
  const page = await runPage("allow");
  try {
    const button = { id: "the clicked button" };
    await (page.buttons.get("Copy the password") as (
      e: unknown,
      b: unknown,
    ) => Promise<void>)(undefined, button);
    assertEquals(
      page.log.flashed,
      [button],
      "the clicked button shows the check",
    );
    assertEquals(page.log.toasts, [], "no note at the bottom for a success");
  } finally {
    page.restore();
  }
});

Deno.test("CA-01 : closing the page clears the copied password from the clipboard", async () => {
  const page = await runPage("allow");
  try {
    await page.buttons.get("Copy the password")!();
    assertEquals(page.log.board, "s3cret");
    page.events.get("pagehide")!();
    assertEquals(
      page.log.board,
      "",
      "cleared when the page is hidden for good",
    );
  } finally {
    page.restore();
  }
  const other = await runPage("allow");
  try {
    await other.buttons.get("Copy the password")!();
    other.log.board = "a link the user copied since";
    other.events.get("unload")!();
    assertEquals(other.log.board, "a link the user copied since");
  } finally {
    other.restore();
  }
});

Deno.test("CA-01 : the edit form's password goes when the sign-in lapses or the form is left", async () => {
  const page = await runPage("allow");
  try {
    await page.buttons.get("Edit")!();
    await tick();
    const field = page.all.find((e) => e.value === "s3cret");
    assertEquals(field !== undefined, true, "the edit form holds it");
    page.timers.filter((t) => t.ms === 5 * 60 * 1000).at(-1)!.f();
    assertEquals(field!.value, "", "emptied when the sign-in lapses");
    assertEquals(page.buttons.has("Show"), true, "back to the read-only view");
  } finally {
    page.restore();
  }
  const left = await runPage("allow");
  try {
    await left.buttons.get("Edit")!();
    await tick();
    const field = left.all.find((e) => e.value === "s3cret")!;
    left.events.get("unload")!();
    assertEquals(field.value, "", "emptied when the page goes");
  } finally {
    left.restore();
  }
});

Deno.test("CA-01 : the sign-in stub only works in a build packaged with --test-page", () => {
  const flag = (testPage: boolean) => {
    const bin = Deno.makeTempDirSync({ prefix: "hune-passwords-bin-" });
    try {
      applyChrome(bin, {
        target: "windows",
        rebrandLauncher: false,
        testPage,
        log: () => {},
      });
      return Deno.readTextFileSync(
        path.join(bin, "hune", "pages", "passwords.js"),
      );
    } finally {
      Deno.removeSync(bin, { recursive: true });
    }
  };
  assertStringIncludes(flag(true), "const TEST_BUILD = true;");
  const release = flag(false);
  assertStringIncludes(release, "const TEST_BUILD = false;");
  assertEquals(release.includes("const TEST_BUILD = true;"), false);
});

Deno.test("CA-01 : in a release build the stub pref changes nothing", async () => {
  const release = Deno.readTextFileSync(path.join(pagesDir, "passwords.js"))
    .replace("const TEST_BUILD = true;", "const TEST_BUILD = false;");
  const page = await runPage("allow", release);
  try {
    await page.buttons.get("Show")!();
    await page.buttons.get("Copy the password")!();
    await tick();
    // The Windows prompt is asked for real, and it was cancelled.
    assertEquals(page.log.prompts, 2);
    assertEquals(page.log.copied, []);
    assertEquals(plain(page.all).length, 0);
  } finally {
    page.restore();
  }
});

Deno.test("passwords page: a primary password is offered, not when there is one", async () => {
  for (const primary of [false, true]) {
    const page = await runPage("allow", undefined, undefined, primary);
    try {
      assertEquals(page.items.has("Lock these passwords"), !primary);
    } finally {
      page.restore();
    }
  }
});

Deno.test("passwords page: once locked, nothing typed or shown stays and the sign-in is asked again", async () => {
  const page = await runPage("allow", undefined, undefined, true);
  try {
    await page.buttons.get("Edit")!();
    await tick();
    assertEquals(plain(page.all).length, 1, "the edit form holds it");
    page.topics.get("hune-passwords-locked")!();
    assertEquals(plain(page.all).length, 0, "emptied");
    assertEquals(page.items.has("Your passwords are locked"), true);
    assertEquals(page.items.has("Unlock"), true);
  } finally {
    page.restore();
  }
});

Deno.test("release build: the answer of the Windows prompt decides, not the fact it closed", async () => {
  const release = Deno.readTextFileSync(path.join(pagesDir, "passwords.js"))
    .replace("const TEST_BUILD = true;", "const TEST_BUILD = false;");
  const yes = await runPage("deny", release, [true, false]);
  try {
    await yes.buttons.get("Copy the password")!();
    assertEquals(yes.log.copied, ["s3cret"], "confirmed: copied");
    assertEquals(yes.log.prompts, 1);
  } finally {
    yes.restore();
  }
  const no = await runPage("allow", release, [false, false]);
  try {
    await no.buttons.get("Copy the password")!();
    assertEquals(no.log.copied, [], "cancelled: nothing");
  } finally {
    no.restore();
  }
});

Deno.test("passwords page: delete goes through Gecko's login manager", async () => {
  const page = await runPage("allow");
  try {
    await page.buttons.get("Delete")!();
    assertEquals(page.log.removed, ["g1"]);
  } finally {
    page.restore();
  }
});

Deno.test("passwords page: a saved edit goes through Gecko's login manager", async () => {
  const page = await runPage("allow");
  try {
    await page.buttons.get("Edit")!();
    await tick();
    page.all.find((e) => e.value === "s3cret")!.value = "n3w";
    const form = page.all.find((e) => e.handlers.submit)!;
    await form.handlers.submit({ preventDefault() {} });
    assertEquals(page.log.modified, ["n3w"]);
  } finally {
    page.restore();
  }
});
