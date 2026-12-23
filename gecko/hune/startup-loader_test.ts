// SPDX-License-Identifier: MPL-2.0
import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import {
  cachedImports,
  classicStartup,
  STARTUP_SCRIPT,
} from "./startup-loader.ts";
import { transformBrowserXhtml } from "../tools/scripts/xhtml.ts";

const sync = (rel: string) =>
  `Promise.resolve(ChromeUtils.importESModule(new URL('${rel}', import.meta.url).href, { global: "current" }))`;

Deno.test("startup loader: lazy chunks come from the startup cache", () => {
  const built = [
    `{"./a/index.ts": () => __vitePreload(() => import('./assets/js/index.js'),true              ?__vite__mapDeps([0,12]):void 0),`,
    `"./b/index.ts": () => __vitePreload(() => import('./assets/js/index25.js').then(n => n.i),true              ?[]:void 0)}`,
  ].join("");
  assertEquals(
    cachedImports(built, "core.js"),
    `{"./a/index.ts": () => ${sync("./assets/js/index.js")},` +
      `"./b/index.ts": () => ${sync("./assets/js/index25.js")}.then(n => n.i)}`,
  );
});

Deno.test("startup loader: static imports stay, an unknown import() stops the package", () => {
  const code = `import { a } from '../../core.js';\nexport { a };`;
  assertEquals(cachedImports(code, "assets/js/a.js"), code);
  assertThrows(
    () => cachedImports("const m = await import('./b.js');", "core.js"),
    Error,
    "core.js: an import() is not rewritten",
  );
});

Deno.test("startup loader: Floorp's injected module script becomes a classic one", () => {
  const injected = transformBrowserXhtml(
    `<html xmlns="http://www.w3.org/1999/xhtml"><head><meta http-equiv="Content-Security-Policy" content="script-src chrome:"/><script src="chrome://browser/content/browser-main.js"/></head><body/></html>`,
  );
  const out = classicStartup(injected);
  assertStringIncludes(out, `<script src="${STARTUP_SCRIPT}" /></head>`);
  assertEquals(out.includes('type="module"'), false);
  assertEquals(out.includes("chrome_root.js"), false);
  assertThrows(() => classicStartup(out), Error, "found 0");
});
