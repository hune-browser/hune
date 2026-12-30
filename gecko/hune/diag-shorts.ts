// SPDX-License-Identifier: MPL-2.0
//
// Diagnosis of #484, never merged: does the Short that opens match the one
// clicked? Hune with its blocker, Hune without, and the Firefox of its
// runtime, in turn, on throwaway profiles, without an account.
//   deno run -A hune/diag-shorts.ts --hune <exe> --release <exe>
//     --firefox <exe> --out <dir>
import * as path from "@std/path";
import { endGuard, launchHune, startGuard } from "./qa-sandbox.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

const arg = (n: string, f = "") => {
  const i = Deno.args.indexOf(n);
  return i >= 0 ? Deno.args[i + 1] : f;
};
const out = path.resolve(arg("--out", "_dist/measure"));
Deno.mkdirSync(out, { recursive: true });
const rounds = Number(arg("--rounds", "1"));
const port = 2990;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const VARIANTS: Record<string, [string, Record<string, unknown>]> = {
  "release-1.0.5": [arg("--release"), {}],
  "release-1.0.5-ublock": [arg("--release"), {}],
  "hune-on": [arg("--hune"), { "hune.blocker.enabled": true }],
  "hune-off": [arg("--hune"), { "hune.blocker.enabled": false }],
  firefox: [arg("--firefox"), {}],
};
const SOURCES = [
  "https://www.youtube.com/@NASA/shorts",
  "https://www.youtube.com/@MrBeast/shorts",
  "https://www.youtube.com/results?search_query=cat+shorts",
];

interface B {
  child: Deno.ChildProcess;
  m: MarionetteClient;
}
async function start(exe: string, profile: string): Promise<B> {
  const { child } = launchHune(exe, {
    args: ["--marionette", "--no-remote", "-profile", profile],
    env: {
      MOZ_CRASHREPORTER_DISABLE: "1",
      MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
    },
  });
  for (let i = 0; i < 300; i++) {
    try {
      (await Deno.connect({ hostname: "127.0.0.1", port })).close();
      return { child, m: await MarionetteClient.connect(port) };
    } catch {
      await sleep(200);
    }
  }
  throw new Error("no marionette");
}

/** The Shorts on screen, in order: their id and where to click. */
const LIST = `
  const [top] = [...document.querySelectorAll('a[href^="/shorts/"]')].filter((a) => a.getBoundingClientRect().height > 120);
  if (top && scrollY < 10 && top.getBoundingClientRect().top > 200) {
    scrollBy({ top: top.getBoundingClientRect().top - 120, behavior: "instant" });
  }
  const seen = new Map();
  for (const a of document.querySelectorAll('a[href^="/shorts/"]')) {
    const id = a.getAttribute("href").split("/")[2].split("?")[0];
    const r = a.getBoundingClientRect();
    if (seen.has(id) || r.width < 80 || r.height < 120) continue;
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + Math.min(r.height / 2, 200));
    if (x < 0 || y < 60 || x > innerWidth || y > innerHeight - 5) continue;
    if (!document.elementFromPoint(x, y)?.closest("a, ytm-shorts-lockup-view-model, ytd-rich-item-renderer")) continue;
    seen.set(id, { id, x, y });
  }
  return [...seen.values()];`;

/** What the page shows: address, the Short in the middle, the player's video. */
const STATE = `
  const w = window.wrappedJSObject ?? window;
  const d = w.document;
  const player = d.querySelector("#shorts-player");
  let video = null;
  try { video = player?.getVideoData?.()?.video_id ?? null; } catch (e) { video = "error " + e; }
  const reels = [...d.querySelectorAll("ytd-reel-video-renderer")];
  const idOf = (r) => { try { return r.data?.command?.reelWatchEndpoint?.videoId ?? r.data?.navigationEndpoint?.reelWatchEndpoint?.videoId ?? /vi(?:_webp)?\\/([\\w-]{11})/.exec(r.innerHTML)?.[1] ?? null; } catch (e) { return "error"; } };
  // The Short in the middle of the page, whatever YouTube calls its element.
  let mid = null;
  for (let e = document.elementFromPoint(innerWidth / 2 - 40, innerHeight / 2); e && e !== document.body && !mid; e = e.parentElement) {
    mid = /\\/vi(?:_webp)?\\/([\\w-]{11})\\//.exec(e.outerHTML)?.[1] ?? null;
  }
  const v = d.querySelector("#shorts-player video");
  const box = d.querySelector("#shorts-container");
  return {
    path: location.pathname + location.search,
    active: reels.filter((r) => r.hasAttribute("is-active")).map((r) => [r.id, idOf(r)]),
    middle: mid,
    video, playing: v ? !v.paused && v.readyState > 2 : null, at: v ? Math.round(v.currentTime * 10) / 10 : null,
    reels: reels.length, scroll: box?.scrollTop ?? null, title: document.title,
    message: (d.querySelector("#shorts-player .ytp-error, yt-playability-error-supported-renderers")?.innerText ?? "").slice(0, 90),
  };`;

const rows: Record<string, unknown>[] = [];
const save = () =>
  Deno.writeTextFileSync(
    path.join(out, "shorts.json"),
    JSON.stringify(rows, null, 1),
  );

async function click(m: MarionetteClient, x: number, y: number, button = 0) {
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x, y, duration: 200, origin: "viewport" },
        { type: "pause", duration: 900 },
        { type: "pointerDown", button },
        { type: "pointerUp", button },
      ],
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
}

/** The page 1.5, 4 and 9 s after a click. */
async function follow(m: MarionetteClient) {
  const states: Record<string, unknown>[] = [];
  for (const ms of [1500, 2500, 5000]) {
    await sleep(ms);
    states.push(await m.executeScript(STATE).catch((e) => ({ e: String(e) })));
  }
  return states;
}

let shots = 0;
async function note(
  m: MarionetteClient,
  row: Record<string, unknown>,
  id: string,
) {
  const states = await follow(m);
  const last = states.at(-1)! as Record<string, unknown>;
  const url = String(last.path).includes(id);
  const video = last.video === null ? null : last.video === id;
  const brief = states.some((s) =>
    (String(s.path).startsWith("/shorts/") && !String(s.path).includes(id)) ||
    (String(s.path).includes(id) && s.video && s.video !== id)
  );
  Object.assign(row, {
    clicked: id,
    urlRight: url,
    videoRight: video,
    middleRight: last.middle === null ? null : last.middle === id,
    otherBriefly: brief,
    states,
  });
  rows.push(row);
  console.log(JSON.stringify({ ...row, states: undefined, last }));
  const first = !rows.some((r) =>
    r !== row && r.clicked && r.variant === row.variant &&
    r.source === row.source
  );
  if ((!url || !video || row.middleRight === false || first) && shots++ < 80) {
    try {
      Deno.writeFileSync(
        path.join(out, `${rows.length}-${row.variant}.png`),
        await m.takeScreenshot({ full: false }),
      );
    } catch { /* the states say it */ }
  }
  save();
}

const guard = await startGuard();
for (let round = 0; round < rounds; round++) {
  const names = Object.keys(VARIANTS);
  for (const variant of round % 2 ? names.toReversed() : names) {
    const [exe, prefs] = VARIANTS[variant];
    const profile = Deno.makeTempDirSync({ prefix: "hune-shorts-" });
    Deno.writeTextFileSync(
      path.join(profile, "user.js"),
      Object.entries({
        ...NEUTRAL_PREFS,
        "hune.onboarding.done": true,
        "hune.onboarding.shown": true,
        "marionette.port": port,
        "intl.accept_languages": "en-US,en",
        ...prefs,
      }).map(([k, v]) => `user_pref("${k}", ${JSON.stringify(v)});\n`).join(""),
    );
    const { m, child } = await start(exe, profile);
    try {
      await m.setContext("chrome");
      if (variant.endsWith("ublock")) {
        await m.send("Addon:Install", {
          path: path.resolve(arg("--xpi")),
          temporary: false,
        });
        await sleep(60000);
        rows.push({
          variant,
          blocker: await m.executeScript(
            `return ChromeUtils.importESModule("resource://hune-modules/HuneBlocker.sys.mjs").HuneBlocker.state();`,
          ),
        });
      }
      if (variant === "hune-on" || variant === "release-1.0.5") {
        let state = "";
        for (let i = 0; i < 120 && state !== "on"; i++) {
          await sleep(1000);
          state = await m.executeScript(
            `return ChromeUtils.importESModule("resource://hune-modules/HuneBlocker.sys.mjs").HuneBlocker.state();`,
          );
        }
        console.log("blocker", state);
        rows.push({ variant, blocker: state });
      }
      await sleep(5000);
      await m.executeScript(
        `window.maximize(); const t = gBrowser.addTrustedTab("about:blank"); gBrowser.selectedTab = t; for (const o of [...gBrowser.tabs]) if (o !== t) gBrowser.removeTab(o); return 1;`,
      );
      await sleep(1000);
      const [first] = await m.send("WebDriver:GetWindowHandles") as string[];
      await m.send("WebDriver:SwitchToWindow", { handle: first, focus: true });
      await m.setContext("content");
      for (const source of SOURCES) {
        const open = async () => {
          await m.sendWithTimeout("WebDriver:Navigate", { url: source }, 60000)
            .catch((e) => console.log("navigate", String(e).slice(0, 120)));
          await sleep(5000);
        };
        const list = () =>
          m.executeScript(LIST) as Promise<
            { id: string; x: number; y: number }[]
          >;
        try {
          await open();
          const there = await list();
          const page = await m.executeScript(
            "return [location.href, document.title, document.body.innerText.slice(0, 200)];",
          );
          console.log(variant, source, JSON.stringify(page), there.length);
          rows.push({ variant, source, page, list: there.map((s) => s.id) });
          // One after the other in the same page: a click, back, another click.
          for (const n of [3, 1, 4, 2, 0, 5]) {
            const shown = await list();
            // The last one: from two screens further down.
            if (n === 5) {
              await m.executeScript(
                "scrollBy({ top: innerHeight * 2, behavior: 'instant' }); return 1;",
              );
              await sleep(3000);
            }
            const s = n === 5 ? (await list()).at(-1) : shown[n];
            if (!s) continue;
            await click(m, s.x, s.y);
            await note(m, { variant, round, source, how: "click", n }, s.id);
            if (n === 4) {
              // Three Shorts further before going back.
              for (let i = 0; i < 3; i++) {
                await m.executeScript(
                  `document.querySelector("#navigation-button-down button")?.click(); return 1;`,
                );
                await sleep(2500);
              }
              const after = await m.executeScript(STATE);
              rows.push({ variant, source, how: "three down", after });
              console.log("down", JSON.stringify(after));
              for (let i = 0; i < 6; i++) {
                if (
                  !String(await m.executeScript("return location.pathname;"))
                    .startsWith("/shorts/")
                ) break;
                await m.executeScript("history.back(); return 1;");
                await sleep(2500);
              }
            } else {
              await m.executeScript("history.back(); return 1;");
            }
            await sleep(3500);
            const at = await m.executeScript("return location.href;");
            if (String(at).includes("/shorts/")) await open();
          }
          // In a background tab, shown five seconds later.
          for (const n of [2, 1]) {
            const s = (await list())[n];
            if (!s) continue;
            const before = await m.send(
              "WebDriver:GetWindowHandles",
            ) as string[];
            await click(m, s.x, s.y, 1);
            await sleep(5000);
            const added =
              (await m.send("WebDriver:GetWindowHandles") as string[])
                .find((h) => !before.includes(h));
            if (!added) {
              rows.push({ variant, source, how: "background", n, none: true });
              continue;
            }
            await m.send("WebDriver:SwitchToWindow", {
              handle: added,
              focus: true,
            });
            await note(
              m,
              { variant, round, source, how: "background", n },
              s.id,
            );
            await m.send("WebDriver:CloseWindow");
            await m.send("WebDriver:SwitchToWindow", {
              handle: first,
              focus: true,
            });
          }
        } catch (e) {
          console.log("ERROR", variant, source, String(e).slice(0, 300));
          rows.push({ variant, source, error: String(e).slice(0, 300) });
          const all = await m.send("WebDriver:GetWindowHandles") as string[];
          await m.send("WebDriver:SwitchToWindow", {
            handle: all[0],
            focus: true,
          });
        }
        save();
      }
    } finally {
      try {
        await m.send("Marionette:Quit", { flags: ["eForceQuit"] });
      } catch { /* closes */ }
      await Promise.race([child.status, sleep(20000)]);
      await sleep(2000);
    }
  }
}
const table: Record<string, number[]> = {};
for (const r of rows) {
  if (!r.clicked) continue;
  const k = `| ${r.variant} | ${r.source} | ${r.how} |`;
  const t = table[k] ??= [0, 0, 0, 0, 0, 0];
  t[0]++;
  if (!r.urlRight) t[1]++;
  if (r.videoRight === false) t[2]++;
  if (r.videoRight === null) t[3]++;
  if (r.middleRight === false) t[4]++;
  if (r.otherBriefly) t[5]++;
}
Deno.writeTextFileSync(
  path.join(out, "results.md"),
  "| Browser | Page | How | Clicks | Other address | Other video | No player | Other in the middle | Another for a moment |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n" +
    Object.entries(table).map(([k, t]) => `${k} ${t.join(" | ")} |`).join("\n"),
);
console.log(Deno.readTextFileSync(path.join(out, "results.md")));
await endGuard(guard);
