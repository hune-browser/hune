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
Deno.writeTextFileSync(file, src);
