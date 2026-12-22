// SPDX-License-Identifier: MPL-2.0
//
// QA check `scale-warning` (#261): Settings > Appearance with a fixed
// Interface size of 70 % (not in the list) in French, day and night. The row
// shows "70 %", says a fixed size ignores the Windows scale, and, when the
// display scale is known and 70 % is far below it, shows the warning. The
// screenshots go to hune-qa/shots (scale-warning-<day|night>.png), the row's
// text to the report. The check fails only when the percent sign is missing
// or the page does not open, or when the listed sizes are out of order (#225:
// 70 % is set elsewhere, so it must sit between "Comme Windows" and 100 %).
//
//   deno run -A hune/qa.ts --only scale-warning

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

const READ = `
  const row = [...document.querySelectorAll(".srow")].find((r) =>
    r.querySelector(".t")?.textContent.trim() === arguments[0]);
  if (!row) return null;
  row.scrollIntoView({ block: "center" });
  // The list is drawn in the page body only while it is open.
  const select = row.querySelector("button.select");
  if (!select) return null;
  select.click();
  const values = [...document.querySelectorAll('.hui-list [role="option"]')].map((o) => o.dataset.value);
  select.click();
  return {
    text: row.textContent.replace(/\s+/g, " ").trim(),
    lines: [...row.querySelectorAll(".d")].filter((d) => !d.hidden).map((d) => d.textContent.trim()),
    dpr: devicePixelRatio,
    values,
  };`;

export async function checkScaleWarning(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const mode of ["day", "night"]) {
    const s = await start(bin, {
      prefs: {
        "hune.onboarding.done": true,
        "intl.locale.requested": "fr",
        "hune.theme.mode": mode,
        "layout.css.devPixelsPerPx": "0.70",
      },
    });
    const { m } = s;
    try {
      await sleep(3000);
      await openTab(m, "about:settings#appearance");
      const row = await poll(
        () => m.executeScript(READ, ["Taille de l'interface"]),
        (r: unknown) => !!r,
        30,
      ) as {
        text: string;
        lines: string[];
        dpr: number;
        values: string[];
      } | null;
      await sleep(500);
      d[`scale-warning-${mode}`] = row;
      try {
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        await Deno.writeFile(
          path.join(OUT, "shots", `scale-warning-${mode}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* evidence, not the check */ }
      if (!row || !row.text.includes("70 %") || row.lines.length < 2) {
        f.push(
          finding(
            "scale-warning",
            `${mode}: Interface size does not show "70 %" and a warning line`,
            JSON.stringify(row),
            "visible bug",
            "hune/chrome/pages/settings.js",
          ),
        );
      }
      const nums = (row?.values ?? []).map(Number).filter((n) => !isNaN(n));
      const sorted = nums.every((n, i) => i === 0 || nums[i - 1] <= n);
      if (row && (row.values[0] !== "auto" || !nums.includes(70) || !sorted)) {
        f.push(
          finding(
            "scale-warning",
            `${mode}: the sizes are not listed in order ("Comme Windows" first, then by number, 70 % included)`,
            row.values.join(" "),
            "visible bug",
            "hune/chrome/pages/settings.js",
          ),
        );
      }
    } finally {
      await quit(s);
    }
  }
}
