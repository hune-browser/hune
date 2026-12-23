// SPDX-License-Identifier: MPL-2.0
//
// How a packaged browser window loads its features (docs/perf/start.md).
//
// Floorp's browser.xhtml starts them with an async module script, whose
// chunks are fetched with import(). Gecko keeps neither in its startup cache:
// every launch compiled 44 scripts again. Worse, a synchronous import into
// the window (Firefox's own browser.js makes some) waits for every module
// still being fetched there, so Firefox's start stood still behind ours.
//
// package.ts rewrites the built files, not Floorp's sources: dev and test
// builds keep Floorp's loader. Each rewrite throws when what it expects is
// not there, so an upstream change stops the package instead of quietly
// bringing the slow path back.

import * as path from "@std/path";

const FLOORP_SCRIPT = "chrome://noraneko-startup/content/chrome_root.js";
export const STARTUP_SCRIPT = "chrome://hune-startup/content/startup.js";

/** One lazy chunk as Vite writes it: `__vitePreload(() => import('./x.js').then((n) => n.i), true ?__vite__mapDeps([1,2]):void 0)`. */
const LAZY =
  /__vitePreload\(\(\) => import\('([^']+)'\)(\.then\((?:\w+|\(\w+\)) => [\w.]+\))?,\s*true\s*\?(?:__vite__mapDeps\(\[[\d,]*\]\)|\[\]):void 0\)/g;

/**
 * A built script (`file`, for the error) with its lazy chunks loaded by
 * importESModule, in the window's own module map.
 */
export function cachedImports(code: string, file: string): string {
  const out = code.replace(
    LAZY,
    (_all, rel: string, then = "") =>
      `Promise.resolve(ChromeUtils.importESModule(new URL('${rel}', import.meta.url).href, { global: "current" }))${then}`,
  );
  // With a quote: comments say "import (" too.
  const left = /\bimport\(\s*["'`]/.exec(out);
  if (left) {
    throw new Error(
      `${file}: an import() is not rewritten: ${
        out.slice(Math.max(0, left.index - 40), left.index + 80)
      }`,
    );
  }
  return out;
}

/** browser.xhtml with Hune's classic start script in place of Floorp's module script. */
export function classicStartup(xhtml: string): string {
  const tags = [...xhtml.matchAll(/<script\b[^>]*\/>/g)].filter((m) =>
    m[0].includes(`"${FLOORP_SCRIPT}"`)
  );
  if (tags.length !== 1) {
    throw new Error(
      `browser.xhtml: expected one ${FLOORP_SCRIPT}, found ${tags.length}`,
    );
  }
  return xhtml.replace(
    tags[0][0],
    () => `<script src="${STARTUP_SCRIPT}" />`,
  );
}

/** Applies both to an unpacked package; returns the number of chunks rewritten. */
export function applyStartupLoader(binDir: string): number {
  const content = path.join(binDir, "noraneko", "content");
  let changed = 0;
  const visit = (rel: string) => {
    for (const e of Deno.readDirSync(path.join(content, rel))) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory) visit(child);
      else if (e.name.endsWith(".js")) {
        const file = path.join(content, child);
        const code = Deno.readTextFileSync(file);
        const out = cachedImports(code, child);
        if (out === code) continue;
        Deno.writeTextFileSync(file, out);
        changed++;
      }
    }
  };
  visit("");
  if (!changed) throw new Error("no lazy chunk found in noraneko/content");
  const xhtml = path.join(
    binDir,
    "browser/chrome/browser/content/browser/browser.xhtml",
  );
  Deno.writeTextFileSync(xhtml, classicStartup(Deno.readTextFileSync(xhtml)));
  Deno.removeSync(path.join(binDir, "noraneko", "startup", "chrome_root.js"));
  return changed;
}
