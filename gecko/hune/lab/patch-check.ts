// SPDX-License-Identifier: MPL-2.0
//
// Temporary (issue #425): the closed-windows check also reports what the
// extensions' tab tracker said, and how many tabs of closed windows it holds.

const file = "hune/qa-closed-windows.ts";
let src = Deno.readTextFileSync(file);
const swap = (from: string, to: string) => {
  if (src.split(from).length !== 2) throw new Error(`not once: ${from}`);
  src = src.replace(from, () => to);
};
swap(`"IOUtils"]) box`, `"IOUtils", "ChromeUtils"]) box`);
swap(
  `out.push(await report("the first window, another left"));`,
  `const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
    const tracker = ExtensionParent.apiManager.global.tabTracker;
    out.push(await report("the first window, another left"));
    out.at(-1).tracker = tracker ? { ids: tracker._tabIds.size, closed: [...tracker._tabIds.values()].filter((t) => t.documentGlobal?.closed !== false).length } : null;
    out.at(-1).said = Services.console.getMessageArray().map(String).filter((s) => /attach ID/.test(s)).map((s) => s.slice(0, 260));
    out.at(-1).before = before;`,
);
swap(
  `    close(first.get());\n`,
  `    const seen = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs").ExtensionParent.apiManager.global.tabTracker;
    const before = first.get().gBrowser.tabs.map((t) => !!seen?._tabs.has(t));
    close(first.get());\n`,
);
Deno.writeTextFileSync(file, src);
