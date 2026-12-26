// SPDX-License-Identifier: MPL-2.0
// deno-lint-ignore-file no-explicit-any
//
// A stand-in for Gecko, for hune/blocker_test.ts: enough to start
// HuneBlocker.sys.mjs and its worker (the very files Hune loads) several
// times on one made-up profile, with an engine that a rule can crash. What
// the real Gecko does is checked by hune/qa-blocker.ts.

import * as path from "@std/path";
import {
  hostKeys,
  LISTS,
  ORDINARY_PAGE,
} from "./chrome/modules/HuneBlockerCore.mjs";

const MODULES = path.join(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "chrome/modules",
);
const CONTENT = "privacy.trackingprotection.content.";
/** The pref that names the lists in use, and the one of those on trial. */
export const USED = CONTENT + "protection.test_list_urls";
export const TRIED = CONTENT + "annotation.test_list_urls";

/** What stays when Hune ends: the files and the prefs. */
export const newProfile = () => ({
  files: new Map<string, string>(),
  prefs: new Map<string, any>([["hune.onboarding.done", true]]),
});

let count = 0;

/**
 * Starts Hune's blocker. `net` gives each list by its file name; without a
 * text the host does not answer. Reading a rule on crash.example ends Hune
 * (on crash-in-use.example: only once the lists are put to use): nothing it
 * had begun goes on. `locale`: the language of the interface.
 */
export async function launch(
  { files, prefs }: ReturnType<typeof newProfile>,
  net: Record<string, string>,
  locale = "en-US",
) {
  const defaults = new Map<string, any>();
  const observers = new Map<string, () => void>();
  /** Holds back the engine's answers, by the pref that names its lists. */
  const gates = new Map<string, Promise<void>>();
  const languages = { appLocaleAsBCP47: locale, acceptLanguages: "en-US, en" };
  const asked: string[] = [];
  let dead = false;
  let closing = false;
  let check = () => {};
  let tell: (what: number | "crash") => void;
  let told: Promise<number | "crash">;
  const listen = () => told = new Promise((r) => tell = r);
  listen();

  const alive = (act: (...args: any[]) => unknown) => (...args: any[]) =>
    new Promise((resolve) => dead || resolve(act(...args)));
  const text = (file: string) => {
    if (!files.has(file)) throw new Error("no file " + file);
    return files.get(file)!;
  };
  const io = {
    makeDirectory: alive(() => {}),
    read: alive((file, { maxBytes }) =>
      new TextEncoder().encode(text(file)).slice(0, maxBytes)
    ),
    readUTF8: alive(text),
    readJSON: alive((file) => JSON.parse(text(file))),
    writeUTF8: alive((file, data) => void files.set(file, data)),
    writeJSON: alive((file, data) =>
      void files.set(file, JSON.stringify(data))
    ),
    remove: alive((file) => void files.delete(file)),
    getChildren: alive(() => [...files.keys()]),
  };

  const probe = (pref: string) => async ({ url }: { url: string }) => {
    await gates.get(pref);
    const rules = files.get(defaults.get(pref)) ?? "";
    if (
      rules.includes("||crash.example^") ||
      pref === USED && rules.includes("||crash-in-use.example^")
    ) {
      dead = true;
      tell("crash");
    }
    if (dead) return await new Promise(() => {});
    const hosts: string[] = hostKeys(new URL(url).hostname);
    return { status: hosts.some((h) => rules.includes(`||${h}^`)) ? 1 : 0 };
  };
  const service = { probeAnnotate: probe(TRIED), probeBlocking: probe(USED) };

  const get = (name: string, or: unknown) =>
    prefs.get(name) ?? defaults.get(name) ?? or;
  const set = (name: string, value: unknown) => {
    prefs.set(name, value);
    observers.get(name)?.();
  };
  const setDefault = (name: string, value: unknown) =>
    void defaults.set(name, value);

  Object.assign(globalThis, {
    IOUtils: io,
    PathUtils: {
      profileDir: "profile",
      join: (...parts: string[]) => parts.join("/"),
      toFileURI: (file: string) => file,
    },
    ChromeUtils: {
      defineESModuleGetters: (lazy: object) =>
        Object.assign(lazy, {
          LISTS,
          ORDINARY_PAGE,
          AddonManager: {
            getAddonsByIDs: () => Promise.resolve([]),
            addAddonListener() {},
          },
          // Long waits do not end by themselves: see `next`.
          setTimeout(run: () => void, ms: number) {
            if (ms < 1000) return setTimeout(run, ms);
            if (ms >= 600_000) {
              check = run;
              tell(ms);
            }
          },
          clearTimeout,
        }),
      generateQI() {},
      registerWindowActor() {},
      unregisterWindowActor() {},
    },
    Cc: new Proxy({}, { get: () => ({ getService: () => service }) }),
    Ci: { nsIContentClassifierService: { Hit: 1, ImportantHit: 2 } },
    Services: {
      startup: {
        get shuttingDown() {
          return closing;
        },
      },
      prefs: {
        getDefaultBranch: () => ({
          setBoolPref: setDefault,
          setCharPref: setDefault,
        }),
        getBoolPref: get,
        getIntPref: get,
        getStringPref: get,
        setIntPref: set,
        setStringPref: set,
        clearUserPref: (name: string) => prefs.delete(name),
        addObserver: (name: string, run: () => void) =>
          observers.set(name, run),
      },
      locale: languages,
      obs: {
        addObserver: (run: () => void, topic: string) =>
          observers.set(topic, run),
        removeObserver() {},
        notifyObservers() {},
      },
      ppmm: { sharedData: { set() {}, flush() {} } },
      tm: { idleDispatchToMainThread: (run: () => void) => run() },
    },
    DOMParser: class {
      parseFromString = () => ({
        querySelector(selector: string) {
          if (selector.includes(".gecko-throws")) throw new Error("syntax");
          return null;
        },
      });
    },
    ChromeWorker: class {
      onmessage = (_: { data: unknown }) => {};
      inside: any = {
        IOUtils: io,
        fetch: (url: string) => {
          asked.push(url.split("/").at(-1)!);
          const answer = net[asked.at(-1)!];
          return Promise.resolve(
            new Response(answer ?? "", { status: answer ? 200 : 503 }),
          );
        },
        postMessage: (data: unknown) => this.onmessage({ data }),
      };
      loaded: Promise<unknown>;
      constructor() {
        const name = `blockerWorker${++count}`;
        (globalThis as any)[name] = this.inside;
        const file = Deno.makeTempFileSync({ suffix: ".mjs" });
        Deno.writeTextFileSync(
          file,
          `const self = globalThis.${name}, { fetch, IOUtils } = self;\n` +
            Deno.readTextFileSync(path.join(MODULES, "HuneBlocker.worker.mjs"))
              .replaceAll(
                "resource://hune-modules",
                path.toFileUrl(MODULES).href,
              ),
        );
        this.loaded = import(path.toFileUrl(file).href)
          .finally(() => Deno.removeSync(file));
      }
      postMessage(data: unknown) {
        this.loaded.then(() => this.inside.onmessage({ data }));
      }
      terminate() {}
    },
  });

  const { HuneBlocker } = await import(
    `./chrome/modules/HuneBlocker.sys.mjs?start=${++count}`
  );
  HuneBlocker.beforeUI();
  HuneBlocker.startup();
  return {
    state: () => HuneBlocker.state() as string,
    /** The wait before the next check of the lists, or "crash". */
    next: () => told,
    /** That wait is over. */
    wait() {
      listen();
      check();
      return told;
    },
    /** The rules Gecko blocks with now. */
    rules: () => files.get(defaults.get(USED)) ?? "",
    trying: () => !!defaults.get(TRIED),
    /** The lists asked for, by file name. */
    asked,
    /** Another language for the interface, or for pages: the next check. */
    speak(change: Partial<typeof languages>) {
      listen();
      Object.assign(languages, change);
      observers.get(
        change.acceptLanguages
          ? "intl.accept_languages"
          : "intl:app-locales-changed",
      )!();
      return told;
    },
    gates,
    /** Hune is being closed. */
    close: () => void (closing = true),
    set,
  };
}
