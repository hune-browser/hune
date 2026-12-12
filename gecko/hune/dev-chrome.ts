// SPDX-License-Identifier: MPL-2.0
//
// The edit loop for Hune's chrome layer (hune/chrome: theme CSS, Hune's
// pages, modules, actors), in seconds instead of a package build
// (docs/dev-loop.md). Copies hune/chrome into an unpacked Hune folder that
// was built once with loose files (package.ts --no-omni), the way apply.ts
// does it, and says how to start it with its caches purged. Never compiles
// Gecko, never rebuilds the Firefox runtime, never starts Hune by itself.
//
//   deno task dev:chrome [--bin _dist/hune-package/windows/Hune] [--test-page]
//
// Once, before: deno run -A hune/package.ts --target windows --no-omni
//   --skip-langpacks --test-page   (about 2 minutes; English only)
// A change under browser-features/ (the SolidJS features) needs that build
// again: its UI is compiled by Vite (feles-build) and injected by
// package.ts.

import * as path from "@std/path";
import { existsSync } from "@std/fs";
import { applyChrome } from "./apply.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);

/** Why a folder cannot take the chrome layer as loose files, or "". */
export function unfit(bin: string): string {
  if (!existsSync(path.join(bin, "chrome.manifest"))) {
    return `${bin} is not an unpacked Hune folder (no chrome.manifest)`;
  }
  if (!existsSync(path.join(bin, "hune", "hune.manifest"))) {
    return `${bin} holds its chrome in omni.ja: build it once with loose files ` +
      `(deno run -A hune/package.ts --target windows --no-omni --skip-langpacks --test-page)`;
  }
  return "";
}

if (import.meta.main) {
  const i = Deno.args.indexOf("--bin");
  const bin = path.resolve(
    i >= 0
      ? Deno.args[i + 1]
      : path.join(ROOT, "_dist", "hune-package", "windows", "Hune"),
  );
  const why = unfit(bin);
  if (why) {
    console.error(`[dev:chrome] ${why}`);
    Deno.exit(1);
  }
  const started = Date.now();
  applyChrome(bin, {
    target: Deno.build.os === "windows" ? "windows" : "linux",
    rebrandLauncher: false,
    testPage: Deno.args.includes("--test-page") ||
      existsSync(path.join(bin, "hune", "pages", "hune-test.html")),
    log: (m) => console.log(`[dev:chrome] ${m}`),
  });
  const exe = path.join(
    bin,
    Deno.build.os === "windows" ? "hune.exe" : "hune-bin",
  );
  console.log(
    `[dev:chrome] hune/chrome copied in ${
      Date.now() - started
    } ms. Quit Hune, then start it with its caches purged:\n` +
      `  "${exe}" -purgecaches -no-remote -profile "${
        path.join(ROOT, "_dist", "dev-profile")
      }"`,
  );
}
