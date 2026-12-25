// SPDX-License-Identifier: MPL-2.0
//
// Temporary (issue #425): starts a browser holding lab.cfg, waits for its
// report, then prints what keeps the closed windows (roots.ts).
//   deno run -A hune/lab/leak.ts --exe <exe> --out <dir> --steps-file <json file>

import * as path from "@std/path";
import { launchHune } from "../qa-sandbox.ts";
import { MarionetteClient } from "../../tools/src/browser_connector.ts";

function arg(name: string, fallback: string): string {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : fallback;
}
const exe = arg("--exe", "");
const out = path.resolve(arg("--out", "_dist/lab"));
const here = path.dirname(path.fromFileUrl(import.meta.url));
const dir = path.dirname(exe);
Deno.mkdirSync(out, { recursive: true });
Deno.copyFileSync(path.join(here, "lab.cfg"), path.join(dir, "lab.cfg"));
Deno.mkdirSync(path.join(dir, "defaults", "pref"), { recursive: true });
Deno.copyFileSync(
  path.join(here, "lab-prefs.js"),
  path.join(dir, "defaults", "pref", "lab-prefs.js"),
);
const profile = Deno.makeTempDirSync({ prefix: "hune-lab-profile-" });
const marionette = Deno.args.includes("--marionette");
const prefs = {
  ...(marionette ? { "marionette.port": 3377 } : {}),
  "hune.onboarding.done": true,
  "browser.shell.checkDefaultBrowser": false,
  "browser.aboutwelcome.enabled": false,
  "datareporting.policy.dataSubmissionEnabled": false,
  "browser.sessionstore.resume_from_crash": false,
  // No new tab page: Firefox's own keeps every closed window.
  ...(Deno.args.includes("--blank")
    ? { "browser.startup.page": 0, "browser.newtabpage.enabled": false }
    : {}),
};
Deno.writeTextFileSync(
  path.join(profile, "user.js"),
  Object.entries(prefs).map(([k, v]) =>
    `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`
  ).join("\n") + "\n",
);
const { child } = launchHune(exe, {
  args: [
    "--headless",
    ...(marionette ? ["--marionette"] : []),
    "--no-remote",
    "-profile",
    profile,
  ],
  env: {
    MOZ_CRASHREPORTER_DISABLE: "1",
    MOZ_HEADLESS: "1",
    MOZ_HEADLESS_WIDTH: "1440",
    MOZ_HEADLESS_HEIGHT: "900",
    HUNE_LAB_DIR: out,
    HUNE_LAB_MODE: "leak",
    HUNE_LAB_STEPS: Deno.readTextFileSync(arg("--steps-file", "")).trim(),
  },
});
const read = (name: string) => {
  try {
    return Deno.readTextFileSync(path.join(out, name));
  } catch {
    return "";
  }
};
const roots = async () => {
  for (const line of read("dumps.txt").split("\n").filter(Boolean)) {
    const [id, gc, cc] = line.split("|");
    console.log(`#### roots of ${id}`);
    const r = await new Deno.Command(Deno.execPath(), {
      args: [
        "run",
        "-A",
        "--v8-flags=--max-old-space-size=11000",
        path.join(here, "roots.ts"),
        gc,
        cc,
        id.startsWith("first") ? "closed-first" : "middle",
      ],
    }).output();
    const text = new TextDecoder().decode(r.stdout) +
      new TextDecoder().decode(r.stderr);
    Deno.writeTextFileSync(path.join(out, `roots-${id}.txt`), text);
    console.log(text);
    for (const f of [gc, cc]) {
      Deno.renameSync(f, path.join(out, path.basename(f)));
    }
  }
};
if (marionette) await MarionetteClient.connect(3377);
const deadline = Date.now() + Number(arg("--minutes", "20")) * 60_000;
let done = false;
void child.status.then(() => done = true);
while (!done && Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 2000));
}
if (!done) child.kill();
await child.status;
console.log(read("leak.txt") || "NO REPORT");
await roots();
Deno.exit(0);
