// SPDX-License-Identifier: MPL-2.0
//
// Temporary (issue #425): the closed-windows check saves the graphs when the
// first window is still there.

const file = "hune/qa-closed-windows.ts";
const src = Deno.readTextFileSync(file);
const at = `out.push(await report("the first window, another left"));`;
if (src.split(at).length !== 2) throw new Error("not once");
Deno.writeTextFileSync(
  file,
  src.replace(`"IOUtils"]) box`, `"IOUtils", "ChromeUtils"]) box`).replace(
    at,
    () =>
      at + `
    if (out.at(-1).alive) await new Promise((done) => {
      Cc["@mozilla.org/memory-info-dumper;1"].getService(Ci.nsIMemoryInfoDumper).dumpGCAndCCLogsToFile("first", true, false, {
        QueryInterface: ChromeUtils.generateQI(["nsIDumpGCAndCCLogsCallback"]),
        onDump() {}, onFinish: done,
      });
    });`,
  ),
);
