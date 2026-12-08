// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for the sleep delay (v0.9 behaviour test, defect 3):
// "Put inactive tabs to sleep, after N minutes" is a rule of its own. The
// memory threshold only adds a sooner rule on top; it is not a condition.
// Here the threshold is out of reach (1 TB), the delay is one minute, and
// one background tab was last used five minutes ago: it must go to sleep;
// the tab in front and a background tab used a moment ago must stay awake.

import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const UNLOAD_PREF = "hune.tabs.autoUnload";

/**
 * A tab inactive for the delay sleeps with no memory pressure; the selected
 * tab and a recently used one do not.
 */
export async function checkTabSleep(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(
        `<!doctype html><title>qa ${
          new URL(req.url).pathname
        }</title><p>sleep qa</p>`,
        { headers: { "content-type": "text/html" } },
      ),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  const fail = (what: string, got: unknown) =>
    f.push(finding("tab-sleep", what, JSON.stringify(got), "visible bug"));
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.theme.mode": "day",
      [UNLOAD_PREF]: JSON.stringify({
        enabled: true,
        memoryThresholdMB: 1_000_000,
        minInactiveMinutes: 1,
        excludePatterns: [],
      }),
    },
  });
  const { m } = s;
  const run = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  try {
    await sleep(3000);
    // One script per tab, each well inside Marionette's 30 s read timeout
    // (the three loads in one script could reach 60 s on a slow runner, and
    // the report then said nothing of where it stood).
    const steps: unknown[] = [];
    d.steps = steps;
    for (const name of ["old", "fresh", "front"]) {
      const u = `${base}/${name}`;
      const t0 = Date.now();
      const got = await run<{ spec: string; busy: boolean }>(
        `return (async () => {
           const [u, name] = arguments;
           const wait = (t) => new Promise((r) => setTimeout(r, t));
           const t = gBrowser.addTrustedTab(u);
           gBrowser.selectedTab = t;
           (window.__huneSleepTabs ??= {})[name] = t;
           for (let i = 0; i < 60 && t.linkedBrowser.currentURI.spec !== u; i++) await wait(250);
           await wait(500);
           return { spec: t.linkedBrowser.currentURI.spec, busy: t.hasAttribute("busy") };
         })();`,
        [u, name],
      );
      steps.push({ name, ...got, ms: Date.now() - t0 });
    }
    const opened = await run<string[]>(
      `return (async () => {
         const q = window.__huneSleepTabs;
         // The tab in front: the third one, the others now sit in the background.
         gBrowser.selectedTab = q.front;
         await new Promise((r) => setTimeout(r, 500));
         window.__huneSleepQa = q;
         // The old tab was last used five minutes ago.
         q.old._lastAccessed = Date.now() - 5 * 60000;
         return [q.old, q.fresh, q.front].map((t) => t.linkedBrowser.currentURI.spec);
       })();`,
    );
    d.opened = opened;

    const state = () =>
      run<{
        old: boolean;
        fresh: boolean;
        front: boolean;
        frontSelected: boolean;
        oldInactiveMs: number;
        memoryMB: number | null;
        stats: string;
        pref: string;
      }>(
        `return (async () => { const q = window.__huneSleepQa;
         const info = await ChromeUtils.requestProcInfo();
         const mem = (info.children ?? []).reduce((a, c) => a + (c.memory ?? 0), info.memory ?? 0);
         let stats = "";
         try { stats = Services.prefs.getStringPref("hune.tabs.autoUnload.stats", ""); } catch (e) {}
         return { old: q.old.hasAttribute("pending"), fresh: q.fresh.hasAttribute("pending"),
           front: q.front.hasAttribute("pending"), frontSelected: gBrowser.selectedTab === q.front,
           oldInactiveMs: Date.now() - q.old.lastAccessed,
           memoryMB: Math.round(mem / 1048576), stats,
           pref: Services.prefs.getStringPref("hune.tabs.autoUnload", "") }; })();`,
      );
    d.before = await state();

    // The timer ticks every 30 s; give it three ticks.
    const after = await poll(state, (v) => v.old, 100);
    d.after = after;
    const stats = (() => {
      try {
        return JSON.parse(after.stats || "{}");
      } catch {
        return {};
      }
    })();
    if (!after.old) {
      if (stats.lastRunAt) {
        fail(
          "a tab unused for longer than the delay did not go to sleep although the memory is far below the threshold",
          { after, note: "the timer ran" },
        );
      } else {
        fail("the sleep timer never ran in 100 s", after);
      }
    }
    if (after.front || !after.frontSelected) {
      fail("the tab in front went to sleep (or lost the front)", after);
    }
    if (after.fresh) {
      fail("a tab used a moment ago went to sleep before its delay", after);
    }
    if ((after.memoryMB ?? 0) >= 1_000_000) {
      fail("the memory threshold was reached: the check proves nothing", after);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
