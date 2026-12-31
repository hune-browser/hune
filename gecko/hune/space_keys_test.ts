// SPDX-License-Identifier: MPL-2.0
//
// The space keys each system gets (hune-theme/shortcuts.ts, #155), applied
// to a stand-in window.
//
//   deno test -A hune/space_keys_test.ts

import { assertEquals } from "@std/assert";

// Loaded by address, so not type-checked (it is browser code).
const { applyShortcuts } = await import(
  new URL(
    "../browser-features/chrome/common/hune-theme/shortcuts.ts",
    import.meta.url,
  ).href
);

/** The space keys a window on `os` ends up with: id to "modifiers keys". */
function keysOn(os: string): Record<string, string> {
  const made: { id: string; attrs: Record<string, string> }[] = [];
  const element = () => {
    const e = {
      id: "",
      attrs: {} as Record<string, string>,
      setAttribute(k: string, v: string) {
        e.attrs[k] = v;
      },
      append() {},
      remove() {},
    };
    made.push(e);
    return e;
  };
  const g = globalThis as Record<string, unknown>;
  const before = g.Services;
  g.Services = {
    appinfo: { OS: os },
    prefs: {
      getStringPref: (_k: string, d: string) => d,
      addObserver() {},
      removeObserver() {},
    },
  };
  try {
    applyShortcuts({
      createXULElement: element,
      getElementById: () => null,
      documentElement: { append() {} },
    })();
  } finally {
    g.Services = before;
  }
  return Object.fromEntries(
    made.filter((e) => e.id.startsWith("hune-key-space")).map((e) => [
      e.id.slice("hune-key-space-".length),
      `${e.attrs.modifiers} ${e.attrs.keycode ?? e.attrs.key}`,
    ]),
  );
}

Deno.test("#155 Windows keeps Ctrl+Alt+arrows", () => {
  assertEquals(keysOn("WINNT"), {
    next: "accel,alt VK_RIGHT",
    prev: "accel,alt VK_LEFT",
    new: "accel,shift  ",
  });
});

Deno.test("#155 macOS leaves Cmd+Option+arrows to the tabs", () => {
  assertEquals(keysOn("Darwin"), {
    next: "accel,control VK_RIGHT",
    prev: "accel,control VK_LEFT",
    new: "accel,shift  ",
  });
});

Deno.test("#155 Linux leaves Ctrl+Alt+arrows to the desktop", () => {
  assertEquals(keysOn("Linux"), {
    next: "accel,alt VK_PAGE_DOWN",
    prev: "accel,alt VK_PAGE_UP",
    new: "accel,shift  ",
  });
});
