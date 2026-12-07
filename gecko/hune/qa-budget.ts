// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `budget` (issue #61, CA-94 of the v0.9
// plan). Start, a local page's load, idle memory, process count and ten tabs,
// each against a wide limit: the runner is slower and noisier than a PC (a
// first start there took 12 s in the smoke test), so the limits catch a
// regression of an order of magnitude (a module that starts a process, a
// cache deleted at each start), not a few percent. The figures are always
// written to the report. Headless: no GPU process, no compositor, so the
// figures say nothing about drawing (docs/light.md, "Budgets in CI").

import { type Finding, finding, poll, quit, sleep, start } from "./qa-core.ts";

/** Limits, in the units of their names. */
export const BUDGET = {
  startMs: 12_000,
  pageLoadMs: 5_000,
  idleProcesses: 8,
  idleMB: 900,
  tenTabsMB: 1_300,
  tenTabsProcesses: 14,
};

export interface Budget {
  startMs: number;
  pageLoadMs: number;
  idleProcesses: number;
  idleMB: number;
  tenTabsMB: number;
  tenTabsProcesses: number;
}

/** What is over its limit, one sentence each. */
export function overBudget(got: Budget, limit: Budget = BUDGET): string[] {
  const over: string[] = [];
  for (const key of Object.keys(limit) as (keyof Budget)[]) {
    if (got[key] > limit[key]) over.push(`${key} ${got[key]} > ${limit[key]}`);
  }
  return over;
}

const PROCS = `
  const info = await ChromeUtils.requestProcInfo();
  const all = [info, ...info.children];
  return { n: all.length, mb: Math.round(all.reduce((a, p) => a + p.memory, 0) / 1048576) };`;

export async function checkBudget(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    () =>
      new Response(
        "<!doctype html><title>qa budget</title><p>" + "x".repeat(2000) +
          "</p>",
        { headers: { "content-type": "text/html" } },
      ),
  );
  const url = `http://127.0.0.1:${server.addr.port}/`;
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "intl.locale.requested": "en-US",
    },
  });
  const { m } = s;
  const run = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  try {
    const startMs = await run<number>(
      `const i = Services.startup.getStartupInfo();
       return i.sessionRestored ? i.sessionRestored - i.process : 0;`,
    );
    await sleep(8000);
    const idle = await run<{ n: number; mb: number }>(
      `return (async () => {${PROCS}})();`,
    );
    const t0 = Date.now();
    await run(`gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`, [
      url,
    ]);
    await poll(
      () =>
        run<string>(
          "return gBrowser.selectedBrowser.currentURI.spec + '|' + (gBrowser.selectedTab.hasAttribute('busy') ? 'busy' : 'complete');",
        ),
      (v) => v === `${url}|complete`,
      30,
    );
    const pageLoadMs = Date.now() - t0;
    for (let i = 0; i < 9; i++) {
      await run(`gBrowser.addTrustedTab(arguments[0]);`, [url]);
    }
    await sleep(12_000);
    const ten = await run<{ n: number; mb: number }>(
      `return (async () => {${PROCS}})();`,
    );
    const got: Budget = {
      startMs: Math.round(startMs),
      pageLoadMs,
      idleProcesses: idle.n,
      idleMB: idle.mb,
      tenTabsMB: ten.mb,
      tenTabsProcesses: ten.n,
    };
    d.got = got;
    d.limits = BUDGET;
    for (const what of overBudget(got)) {
      f.push(finding("budget", what, JSON.stringify(got), "visible bug"));
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
