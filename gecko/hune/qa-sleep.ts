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
const SLEEP_AFTER_A_MINUTE = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  [UNLOAD_PREF]: JSON.stringify({
    enabled: true,
    minInactiveMinutes: 1,
    excludePatterns: [],
  }),
};

/** Classic editors (TinyMCE, CKEditor 4) write in a frame of their own with no address. */
const EDITOR = (what: string) =>
  `<!doctype html><title>${what}</title><iframe id="e"${
    what === "srcdoc" ? ' srcdoc="<body>"' : ""
  }></iframe><script>
addEventListener("load", () => setTimeout(() => {
  const { contentWindow: win, contentDocument: doc } = e;
  doc.body.contentEditable = true;
  win.focus();
  doc.body.focus();
  doc.execCommand("insertText", false, "a message");
  document.title = "${what}: " + doc.body.textContent;
}, 500));
</script>`;

/** Types in a field, as the keyboard does; "sent" then empties it by script,
 *  as a chat does, but for the mark an editor leaves in an empty field. */
const DRAFTS = (what: string) =>
  what === "blank" || what === "srcdoc"
    ? EDITOR(what)
    : what === "frame"
    ? `<!doctype html><title>frame</title><iframe src="/rich"></iframe>`
    : `<!doctype html><title>${what}</title>
<${what === "form" ? "textarea" : "div contenteditable"} id="f"></${
      what === "form" ? "textarea" : "div"
    }><script>
const read = () => f.value ?? f.textContent;
const tell = () => { (parent === window ? document : parent.document).title = "${what}: " + read(); };
const type = () => {
  sessionStorage.typed = 1;
  focus();
  f.focus();
  document.execCommand("insertText", false, "a message");
  if ("${what}" === "sent") f.textContent = "\\ufeff\\u200b";
  tell();
};
// Once drawn: a frame takes the focus only then.
const typed = sessionStorage.typed;
addEventListener("load", () => setTimeout(typed ? tell : type, 500));
</script>`;

/**
 * A message being written keeps its tab awake (#461). Of six tabs last used
 * five minutes ago, the four with text left in a rich text field, three of
 * them in a frame, stay awake; the one whose text was sent sleeps, and so does the
 * one with a form field, which has its text again once awake. The same in a
 * folded folder, whose tabs sleep after a delay of its own.
 */
export async function checkTabSleepDraft(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "tab-sleep-draft",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "browser-features/chrome/common/tab-auto-unload/drafts.ts",
      ),
    );
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(DRAFTS(new URL(req.url).pathname.slice(1)), {
        headers: { "content-type": "text/html" },
      }),
  );
  const s = await start(bin, { prefs: SLEEP_AFTER_A_MINUTE });
  const { m } = s;
  const written = ["rich", "frame", "blank", "srcdoc"];
  const all = [...written, "sent", "form"];
  const state = () =>
    m.executeScript(
      `return Object.fromEntries(Object.entries(window.__drafts).map(([name, t]) =>
         [name, { asleep: t.hasAttribute("pending"), title: t.label }]));`,
    ) as Promise<Record<string, { asleep: boolean; title: string }>>;
  try {
    await m.setContext("chrome");
    await sleep(3000);
    for (const name of all) {
      await m.executeScript(
        `const [name, url] = arguments;
         gBrowser.selectedTab = (window.__drafts ??= {})[name] = gBrowser.addTrustedTab(url);
         return true;`,
        [name, `http://127.0.0.1:${server.addr.port}/${name}`],
      );
      // Until then the tab is named after its address.
      await poll(state, (v) => /^[a-z]+:/.test(v[name].title), 20);
    }
    const before = await state();
    d.before = before;
    for (
      const [name, text] of [
        ...written.map((name) => [name, "a message"]),
        ["sent", ""],
      ]
    ) {
      const got = before[name].title.split(":")[1] ?? "";
      if (got.replace(/[\s\u200b\ufeff]/g, " ").trim() !== text) {
        fail(`${name}: the test page did not type its text`, before);
      }
    }
    await m.executeScript(
      `gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank");
       for (const t of Object.values(window.__drafts)) t._lastAccessed = Date.now() - 5 * 60000;
       return true;`,
    );
    // The timer ticks every 30 s.
    const after = await poll(
      state,
      (v) => v.sent.asleep && v.form.asleep,
      100,
    );
    d.after = after;
    for (const name of written) {
      if (after[name].asleep) {
        fail(
          `${name}: a tab with a message being written went to sleep`,
          after,
        );
      }
    }
    for (const name of ["sent", "form"]) {
      if (!after[name].asleep) {
        fail(`${name}: a tab with nothing to lose did not sleep`, after);
      }
    }
    await m.executeScript(
      `gBrowser.selectedTab = window.__drafts.form; return true;`,
    );
    const woken = await poll(
      state,
      (v) => !v.form.asleep && /a message$/.test(v.form.title),
      15,
    );
    d.woken = woken.form;
    if (!/a message$/.test(woken.form.title)) {
      fail("form: the text of a form field is not back after sleep", woken);
    }
    // A folded folder puts its tabs to sleep too, after its own delay.
    await m.executeScript(
      `const { rich, form } = window.__drafts;
       Services.prefs.setIntPref("hune.tabs.folderSleepDelay", 1);
       const folder = gBrowser.addTabGroup([rich, form], { label: "QA" });
       gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank");
       setTimeout(() => { folder.collapsed = true; }, 500);
       return true;`,
    );
    const folded = await poll(state, (v) => v.form.asleep, 20);
    // The two go to sleep in one batch.
    await sleep(1000);
    d.folded = { ...folded, rich: (await state()).rich };
    if (!folded.form.asleep) {
      fail("form: its folder is folded and it did not sleep", folded);
    }
    if ((await state()).rich.asleep) {
      fail(
        "rich: a tab with a message being written went to sleep with its folder",
        d.folded,
      );
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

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
