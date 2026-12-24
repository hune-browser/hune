// SPDX-License-Identifier: MPL-2.0
//
// Floorp's user style sheets (browser-features/chrome/common/chrome-css): the
// "style sheet rebuilt" message is for a rebuild someone asked for.

import { assertEquals } from "@std/assert";
import { stop, transform } from "esbuild";

const SERVICE = new URL(
  "../browser-features/chrome/common/chrome-css/service.tsx",
  import.meta.url,
);

/** service.tsx as Gecko runs it, with the few globals and imports it reads. */
async function loadService(globals: Record<string, unknown>) {
  const { code } = await transform(await Deno.readTextFile(SERVICE), {
    loader: "tsx",
    format: "cjs",
  });
  await stop();
  const module = { exports: {} as Record<string, unknown> };
  const imports = {
    createSignal: (value: unknown) => [() => value, () => {}],
    default: { t: () => "rebuilt" },
    __esModule: true,
  };
  new Function(
    "module",
    "require",
    "globalThis",
    ...Object.keys(globals),
    code,
  )(
    module,
    () => imports,
    globals,
    ...Object.values(globals),
  );
  // deno-lint-ignore no-explicit-any
  return (module.exports as any).ChromeCSSService.getInstance();
}

Deno.test("user style sheets: no 'rebuilt' message as a window starts, one when asked (#357)", async () => {
  const said: string[] = [];
  const service = await loadService({
    ChromeUtils: { importESModule: () => ({}) },
    Ci: { nsIStyleSheetService: {} },
    Services: { prefs: { getStringPref: () => "css" } },
    IOUtils: {
      exists: () => Promise.resolve(true),
      getChildren: () => Promise.resolve([]),
    },
    StatusPanel: {
      set _label(text: string) {
        said.push(text);
      },
    },
    addEventListener: () => {},
    // The menu needs a window; init() goes on without it.
    console: { ...console, error: () => {} },
  });
  const rebuild = service.rebuild.bind(service);
  let first: Promise<void> | undefined;
  service.rebuild = () => (first = rebuild());
  // The folder is listed after init() has returned, as in a window.
  service.init();
  assertEquals(service.initialized, true);
  await first;
  assertEquals(said, []);
  await rebuild();
  assertEquals(said, ["rebuilt"]);
});

Deno.test("Lepton's sheets are text in the script of a dev build only (#357)", async () => {
  const css = new URL(
    "../browser-features/chrome/common/designs/utils/css.ts",
    import.meta.url,
  );
  const text = async (dev: string) => {
    const { code } = await transform(await Deno.readTextFile(css), {
      loader: "ts",
      format: "esm",
      minifySyntax: true,
      treeShaking: true,
      define: { "import.meta.env.DEV": dev },
    });
    await stop();
    return code.includes("leptonChromeStylesRaw") ||
      code.includes("leptonContentStylesRaw");
  };
  assertEquals(await text("true"), true);
  assertEquals(await text("false"), false);
});
