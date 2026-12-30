// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: #436.
//   launcher-loading  Ctrl+T while a page is still loading (slow, redirected,
//                     or moved on by its own script): the floating field
//                     holds only what is typed in it, the usual sites stay
//                     listed; Escape brings the page's address back.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const CTRL = "\uE009";
const ENTER = "\uE007";
const ESCAPE = "\uE00C";
const DELAY = 4000;

type State = {
  value: string;
  open: boolean;
  rows: number;
  url: string;
};

export async function checkLauncherLoading(
  bin: string,
  data: Record<string, unknown>,
  findings: Finding[],
): Promise<void> {
  const page = (body: string) =>
    new Response(`<!doctype html><title>loading</title><body>${body}`, {
      headers: { "content-type": "text/html" },
    });
  const srv = serve(async (req) => {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/slow")) {
      await sleep(DELAY);
      return page("slow");
    }
    if (pathname.startsWith("/redirect")) {
      await sleep(DELAY);
      return Response.redirect(`${srv.origin}/landed`, 302);
    }
    if (pathname === "/hop") {
      return page(
        `hop<script>setTimeout(() => location.replace("/hopped"), ${DELAY})</script>`,
      );
    }
    return page(pathname);
  });
  const s = await start(bin, { prefs: QUIET });
  const m = s.m;
  const states: Record<string, State> = {};
  try {
    await m.setContext("chrome");
    await sleep(3000);
    const run = async <T>(script: string, args: unknown[] = []) =>
      await m.executeScript(script, args) as T;
    const read = () =>
      run<State>(`
        return {
          value: gURLBar.value,
          open: document.documentElement.hasAttribute("hune-launcher"),
          rows: gURLBar.view.isOpen
            ? document.querySelectorAll("#urlbar .urlbarView-row").length
            : 0,
          url: gBrowser.selectedBrowser.currentURI.spec,
        };`);
    const actions = async (list: unknown[]) => {
      await m.send("WebDriver:PerformActions", {
        actions: [{ type: "key", id: "kb", actions: list }],
      });
    };
    const press = (keys: string[]) =>
      actions(keys.flatMap((value) => [
        { type: "keyDown", value },
        { type: "keyUp", value },
      ]));
    const ctrlT = async () => {
      await actions([
        { type: "keyDown", value: CTRL },
        { type: "keyDown", value: "t" },
        { type: "keyUp", value: "t" },
        { type: "keyUp", value: CTRL },
      ]);
      await sleep(700);
    };
    /** The address typed in the bar and validated, as a person does it. */
    const go = async (name: string) => {
      await run("gURLBar.select();");
      await press([...`${srv.origin}/${name}`, ENTER]);
      await sleep(800);
    };
    const landed = async (name: string) => {
      const until = Date.now() + 20_000;
      while (Date.now() < until && !(await read()).url.endsWith(`/${name}`)) {
        await sleep(300);
      }
      await sleep(1200);
    };
    const expect = async (
      step: string,
      ok: (v: State) => boolean,
      what: string,
    ) => {
      const state = states[step] = await read();
      if (!ok(state)) {
        findings.push(
          finding(
            "launcher-loading",
            step,
            `${what}: ${JSON.stringify(state)}`,
            "visible bug",
          ),
        );
      }
    };
    const shot = async (name: string) => {
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      await Deno.writeFile(
        path.join(OUT, "shots", `launcher-loading-${name}.png`),
        await m.takeScreenshot({ full: false }),
      );
    };
    const empty = (v: State) => v.open && v.value === "" && v.rows > 0;

    // A visited page, so the usual sites have something to list.
    await go("seen");
    await landed("seen");

    for (
      const [name, end] of [
        ["slow", "slow"],
        ["redirect", "landed"],
        ["hop", "hopped"],
      ]
    ) {
      await go(name);
      await ctrlT();
      await expect(`${name}, during`, empty, "not an empty field with sites");
      await landed(end);
      await expect(`${name}, after`, empty, "not an empty field with sites");
      await shot(name);
      await press([ESCAPE]);
      await sleep(600);
      await expect(
        `${name}, closed`,
        (v) => !v.open && v.value.endsWith(`/${end}`),
        "the page's address did not come back",
      );
    }

    await go("slow-typed");
    await ctrlT();
    await press(["q", "z"]);
    await landed("slow-typed");
    await expect(
      "half typed",
      (v) => v.open && v.value === "qz",
      "not only the typed text",
    );
    await press([ESCAPE]);
    await sleep(400);
    if ((await read()).open) await press([ESCAPE]);
    await sleep(600);
    await expect(
      "half typed, closed",
      (v) => !v.open && v.value.endsWith("/slow-typed"),
      "the page's address did not come back",
    );

    await go("slow-picked");
    await ctrlT();
    await press([...`${srv.origin}/picked`, ENTER]);
    await landed("picked");
    await expect(
      "picked",
      (v) => !v.open && v.value.endsWith("/picked"),
      "the new tab's address is not shown",
    );
    await sleep(DELAY);
    await run("gBrowser.tabContainer.advanceSelectedTab(-1, true);");
    await sleep(600);
    await expect(
      "picked, back on the first tab",
      (v) => v.value.endsWith("/slow-picked"),
      "the first tab's address is not shown",
    );
  } finally {
    data.states = states;
    await quit(s);
    await srv.close();
  }
}
