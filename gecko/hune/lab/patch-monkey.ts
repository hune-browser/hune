// SPDX-License-Identifier: MPL-2.0
//
// Temporary (issue #425): the monkey prints when each action starts and how
// long it took, and waits a minute after a hang to see whether Hune comes
// back, instead of restarting at once.

const file = Deno.args[0];
let src = Deno.readTextFileSync(file);
const swap = (from: string, to: string) => {
  if (src.split(from).length !== 2) throw new Error(`not once: ${from}`);
  src = src.replace(from, () => to);
};
swap(
  `await withTimeout(run(s.m, a), 20_000, a);`,
  `const t1 = Date.now();
          const p = run(s.m, a);
          p.then(() => { if (Date.now() - t1 > 3000) console.log("[lab] slow", b, next - 1, a, Date.now() - t1, "ms, ended", Date.now()); },
            (e) => console.log("[lab] error", b, next - 1, a, Date.now() - t1, "ms", String(e).slice(0, 300)));
          if (b >= 110) console.log("[lab]", t1, b, next - 1, a);
          await withTimeout(p, 20_000, a);`,
);
swap(
  `if (!(await ping(s.m, 15_000))) {`,
  `if (!(await ping(s.m, 15_000))) {
        console.log("[lab] hang", Date.now(), b, failed);
        for (let k = 0; k < 6; k++) {
          await sleep(10_000);
          console.log("[lab] ping", Date.now(), await ping(s.m, 5_000));
        }`,
);
swap(
  `return (await minimizedMemory(x.m)).mb;`,
  `const all = await minimizedMemory(x.m);
    console.log("[lab] settled", JSON.stringify(all));
    console.log("[lab] made of", await chrome(x.m, \`
      const mgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
      const by = {};
      await new Promise((r) => mgr.getReports((process, path, kind, units, amount) => {
        if (units !== 0) return;
        const p = process.replace(/\\\\(pid.*/, "").trim() || "Main";
        const top = path.match(/^explicit\\\\/window-objects\\\\/top\\\\(none\\\\)/) ? "DETACHED"
          : path.startsWith("explicit/") ? path.split("/").slice(0, 2).join("/")
          : /^(resident-unique|gfx-|gpu|canvas|images)/.test(path) ? path : "";
        if (!top) return;
        const k = p + " | " + top;
        by[k] = (by[k] ?? 0) + amount / 1048576;
      }, null, r, null, false));
      return JSON.stringify(Object.entries(by).filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => k + " " + v.toFixed(1)));
    \`));
    return all.mb;`,
);
Deno.writeTextFileSync(file, src);
