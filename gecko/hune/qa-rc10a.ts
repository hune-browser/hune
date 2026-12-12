// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, RC10 agent A: the welcome's import step.
//   rc10-import  A2 the passwords row (no description line, a CSV button on
//                its right, shown only when ticked); A3 the icon pass box
//                keeps its height from the first draw to the end; A5 after
//                an import, Back shows the done state and Continue goes on
//                without asking for the import again.

import { type Finding, finding, poll, quit, sleep, start } from "./qa-core.ts";
import {
  FIREFOX,
  iconSite,
  openWelcome,
  plant,
  unplant,
} from "./qa-onboarding.ts";

const PAGE = "hune/chrome/pages/import.js";

const STEP =
  `return document.querySelector(".step:not([hidden])")?.dataset.step ?? "";`;

export async function checkRc10Import(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const sites = Array.from({ length: 6 }, () => iconSite(2500));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.test.allowLocalIcons": true,
    },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [{ ...FIREFOX, logins: true }],
      origins: sites.map((x) => x.origin),
      bookmarks: 30,
      history: 0,
      cookies: 0,
    });
    await openWelcome(m, "import");
    await poll(
      () =>
        m.executeScript(
          "return document.querySelectorAll('.what .srow').length;",
        ),
      (n: number) => n > 0,
      30,
    );

    // A2: the passwords row.
    const row = await m.executeScript(`
      const r = [...document.querySelectorAll(".what .srow")].find((x) => x.querySelector("input")?.value === "passwords");
      if (!r) return null;
      const input = r.querySelector("input");
      const btn = r.querySelector(".imp-csv-pick");
      const seen = () => ({ hidden: !btn || btn.hidden, width: btn ? btn.getBoundingClientRect().width : 0 });
      const out = { description: !!r.querySelector(".main .d"), button: !!btn, ticked: input.checked, off: seen() };
      input.click();
      out.on = seen();
      if (btn && !btn.hidden) {
        const b = btn.getBoundingClientRect(), rr = r.getBoundingClientRect();
        out.right = b.left > rr.left + rr.width / 2;
        out.icon = !!btn.querySelector("svg");
      }
      input.click();
      out.offAgain = seen();
      return out;
    `);
    d.passwordsRow = row;
    if (!row) {
      f.push(finding(
        "rc10-import",
        "A2: no passwords row to check (the fixture's logins.json was not offered)",
        "null",
        "visible bug",
        PAGE,
      ));
    } else if (
      row.description || !row.button || !row.off.hidden || row.on.hidden ||
      !row.right || !row.icon || !row.offAgain.hidden
    ) {
      f.push(finding(
        "rc10-import",
        "A2: the passwords row must have no description line and a CSV button on its right, shown only when ticked",
        JSON.stringify(row),
        "visible bug",
        PAGE,
      ));
    }

    // Only the bookmarks and their icons, then import. The step goes on by
    // itself.
    const continueLabel = await m.executeScript(`
      for (const i of document.querySelectorAll(".what input.check")) if (!["bookmarks", "icons"].includes(i.value) && i.checked) i.click();
      return document.getElementById("next").textContent;
    `);
    await m.executeScript(`document.getElementById("next").click();`);
    await poll(() => m.executeScript(STEP), (v: string) => v !== "import", 60);
    const labelAfter = await m.executeScript(
      `return document.getElementById("next").textContent;`,
    );

    // A5: Back shows the done state. A3: the box does not change height.
    await m.executeScript(`
      window.__qa = { heights: [], phases: [], runs: [] };
      const box = document.querySelector("#browsers .imp-icons");
      const what = document.querySelector(".what");
      new MutationObserver((rs) => { for (const r of rs) window.__qa.runs.push(r.target.dataset.state); })
        .observe(what, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
      const tick = () => {
        const h = box.getBoundingClientRect().height;
        if (h > 0 && box.childElementCount) {
          window.__qa.heights.push(Math.round(h * 10) / 10);
          const p = box.dataset.phase;
          if (window.__qa.phases.at(-1) !== p) window.__qa.phases.push(p);
        }
        if (!window.__qa.stop) requestAnimationFrame(tick);
      };
      tick();
      document.getElementById("back").click();
    `);
    await poll(() => m.executeScript(STEP), (v: string) => v === "import", 10);
    const back = await m.executeScript(`
      return {
        summary: document.querySelector(".imp-summary")?.textContent ?? "",
        states: [...document.querySelectorAll(".what .srow")].map((r) => r.dataset.state ?? ""),
        next: document.getElementById("next").textContent,
      };
    `);
    await poll(
      () =>
        m.executeScript(
          `return document.querySelector("#browsers .imp-icons")?.dataset.phase ?? "";`,
        ),
      (v: string) => v === "done" || v === "",
      40,
    );
    await m.executeScript(`
      window.__qa.runs.length = 0;
      document.getElementById("next").click();
    `);
    await sleep(1200);
    const after = await m.executeScript(`
      window.__qa.stop = true;
      return { step: document.querySelector(".step:not([hidden])")?.dataset.step ?? "", ...window.__qa };
    `);
    const heights: number[] = after.heights;
    const spread = heights.length
      ? Math.max(...heights) - Math.min(...heights)
      : -1;
    d.import = {
      continueLabel,
      labelAfter,
      back,
      step: after.step,
      runs: after.runs,
      phases: after.phases,
      spread,
      samples: heights.length,
    };

    if (
      !/\d/.test(back.summary) ||
      back.states.some((x: string) => x === "waiting" || x === "running") ||
      back.next !== labelAfter
    ) {
      f.push(finding(
        "rc10-import",
        "A5: Back after an import must show the done state and a Continue button, not the import again",
        JSON.stringify(back),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    if (
      after.step === "import" ||
      after.runs.some((x: string) => x === "waiting" || x === "running")
    ) {
      f.push(finding(
        "rc10-import",
        "A5: Continue after Back must go on, not import a second time",
        JSON.stringify({ step: after.step, runs: after.runs }),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    if (heights.length < 3 || spread > 1) {
      f.push(finding(
        "rc10-import",
        "A3: the icon pass box must keep its height from the first draw to the end state",
        JSON.stringify({
          spread,
          samples: heights.length,
          phases: after.phases,
        }),
        "visible bug",
        "hune/chrome/pages/import.css",
      ));
    }
  } finally {
    for (const x of sites) await x.close();
    await unplant(s, base);
    await quit(s);
  }
}
