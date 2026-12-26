// SPDX-License-Identifier: MPL-2.0
//
// The rules behind hune/qa-small104.ts (1.0.4, #101 #190 #123 #201), read
// without a browser: the launcher's shadow, the stylesheet and the strings.
//
//   deno test -A --unstable-sloppy-imports hune/qa_small104_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  launcherShadowFault,
  SHADOW_CLIP_MARGIN,
  shadowLayers,
} from "./qa-small104.ts";
import { usableLinks } from "./chrome/modules/HuneLauncherLinks.sys.mjs";
import { MAX_LINKS } from "../browser-features/chrome/common/hune-launcher/types.ts";

const root = path.fromFileUrl(new URL("../", import.meta.url));
const read = (p: string) =>
  Deno.readTextFileSync(path.join(root, p)).replaceAll("\r\n", "\n");

const ONE = "rgba(0, 0, 0, 0.5) 0px 12px 32px -12px";

Deno.test("#190: a computed shadow is read layer by layer", () => {
  assertEquals(shadowLayers("none"), []);
  assertEquals(shadowLayers(null), []);
  assertEquals(shadowLayers(ONE), [{ y: 12, blur: 32, spread: -12 }]);
  assertEquals(
    shadowLayers(
      "rgba(0, 0, 0, 0.5) 0px 24px 64px 0px, rgba(0, 0, 0, 0.5) 0px 2px 8px 0px",
    ).length,
    2,
  );
});

Deno.test("#190: the launcher's shadow is one, the same on both halves, inside Firefox's clip", () => {
  assertEquals(launcherShadowFault(ONE, ONE), null);
  const old =
    "rgba(0, 0, 0, 0.5) 0px 24px 64px 0px, rgba(0, 0, 0, 0.5) 0px 2px 8px 0px";
  assertEquals(
    typeof launcherShadowFault("none", old),
    "string",
    "the old one",
  );
  assertEquals(typeof launcherShadowFault(ONE, "none"), "string");
  assertEquals(
    typeof launcherShadowFault(
      "rgba(0, 0, 0, 0.5) 0px 24px 64px 0px",
      "rgba(0, 0, 0, 0.5) 0px 24px 64px 0px",
    ),
    "string",
    "past the clip",
  );
  assertEquals(SHADOW_CLIP_MARGIN, 32);
});

Deno.test("#190: the stylesheet gives both halves the launcher's one shadow", () => {
  const css = read("hune/chrome/theme/misc.css");
  assertEquals(
    css.includes("--hune-launcher-shadow: 0 12px 32px -12px"),
    true,
    "the token",
  );
  assertEquals(
    /0 24px 64px/.test(css),
    false,
    "no shadow wider than the surface is clipped at",
  );
  assertEquals(
    /#urlbar\[open\] > :is\(#urlbar-background, \.urlbar-background\),\n:root\[hune-theme\]\[hune-launcher\] #urlbar\[open\] \.urlbarView-background \{[^}]*box-shadow: var\(--hune-launcher-shadow\)/
      .test(css),
    true,
    "the field's half and the results' half carry it",
  );
});

Deno.test("#190: the launcher lists usable links only, at most MAX_LINKS", () => {
  const rows = [
    { url: "https://a.test/" },
    { url: "about:blank" },
    { url: "file:///c:/x" },
    ...Array.from({ length: 20 }, (_, i) => ({ url: `http://s${i}.test/` })),
  ];
  const links = usableLinks(rows, MAX_LINKS);
  assertEquals(links.length, MAX_LINKS);
  assertEquals(
    links.every((l: { url: string }) => /^https?:/.test(l.url)),
    true,
  );
});

Deno.test("#123: an extension's icon is exempt from Hune's button rounding", () => {
  const css = read("hune/chrome/theme/topbar.css");
  assertEquals(
    /toolbarbutton:is\(\.webextension-browser-action[^)]*\) \.toolbarbutton-icon \{\s*border-radius: 0 !important;/
      .test(css),
    true,
  );
});
