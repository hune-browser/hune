// SPDX-License-Identifier: MPL-2.0
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from "@std/assert";
import * as path from "@std/path";
import * as esbuild from "esbuild";
import {
  applyStartupLoader,
  cachedImports,
  classicStartup,
  STARTUP_SCRIPT,
} from "./startup-loader.ts";
import { transformBrowserXhtml } from "../tools/scripts/xhtml.ts";

const sync = (rel: string) =>
  `Promise.resolve(ChromeUtils.importESModule(new URL('${rel}', import.meta.url).href, { global: "current" }))`;

const LAZY =
  `export const load = () => __vitePreload(() => import('./assets/js/index.js'),true              ?__vite__mapDeps([0,12]):void 0);`;

const refused = async (code: string, why: string) => {
  try {
    await assertRejects(
      () => cachedImports(code, "core.js"),
      Error,
      `core.js: ${why}`,
    );
  } finally {
    await esbuild.stop();
  }
};

Deno.test("startup loader: lazy chunks come from the startup cache", async () => {
  const built = [
    `const chunks = {"./a/index.ts": () => __vitePreload(() => import('./assets/js/index.js'),true              ?__vite__mapDeps([0,12]):void 0),`,
    `"./b/index.ts": () => __vitePreload(() => import('./assets/js/index25.js').then(n => n.i),true              ?[]:void 0)}`,
  ].join("");
  assertEquals(
    await cachedImports(built, "core.js"),
    `const chunks = {"./a/index.ts": () => ${sync("./assets/js/index.js")},` +
      `"./b/index.ts": () => ${sync("./assets/js/index25.js")}.then(n => n.i)}`,
  );
  await esbuild.stop();
});

Deno.test("startup loader: static imports, comments and methods named import stay", async () => {
  const code = `import { a } from '../../core.js';
// import(name) in a comment
const load = async () => await a.import(name);
export { a, load };`;
  assertEquals(await cachedImports(code, "assets/js/a.js"), code);
  await esbuild.stop();
});

Deno.test("startup loader: any import() left stops the package", async () => {
  const left = "an import() is not rewritten";
  await refused("const load = () => import('./b.js');", left);
  await refused("const load = (name) => import(name);", left);
  await refused("const load = (n) => import(/* x */ `./${n}.js`);", left);
});

Deno.test("startup loader: a top-level await stops the package", async () => {
  await refused("const a = await start();", "importESModule cannot load it");
});

Deno.test("startup loader: a chunk's style sheet stops the package", async () => {
  const dir = Deno.makeTempDirSync({ prefix: "hune-loader-" });
  const write = (rel: string, text: string) => {
    const file = path.join(dir, rel);
    Deno.mkdirSync(path.dirname(file), { recursive: true });
    Deno.writeTextFileSync(file, text);
  };
  try {
    const xhtml = "browser/chrome/browser/content/browser/browser.xhtml";
    write("noraneko/content/core.js", LAZY);
    write("noraneko/content/assets/svg/a.svg", "<svg/>");
    write("noraneko/startup/chrome_root.js", "");
    write(
      xhtml,
      `<script src="chrome://noraneko-startup/content/chrome_root.js" type="module" async="async" />`,
    );
    assertEquals(await applyStartupLoader(dir), 1);
    assertStringIncludes(
      Deno.readTextFileSync(path.join(dir, xhtml)),
      STARTUP_SCRIPT,
    );
    write("noraneko/content/assets/css/panel.css", "a{}");
    await assertRejects(
      () => applyStartupLoader(dir),
      Error,
      "noraneko/content/assets/css/panel.css",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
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
