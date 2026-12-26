// SPDX-License-Identifier: MPL-2.0
//
// Hune's memory page (about:usage, hune://memory): how much memory Hune
// uses, split by space, which tabs take it, and a way to give it back, all
// on this page. Reads the process list every five seconds
// (ChromeUtils.requestProcInfo); a tab's share is its process's memory
// divided by the tabs that process holds (one process per site). What each
// extension takes needs the engine's full memory report, far dearer: it is
// read only when asked, and never on a timer. Spaces are
// read only (HuneMemoryCore.mjs). Sleeping a tab is Firefox's own unload:
// the tab stays, its page is dropped and comes back when the tab is opened.

"use strict";

(async () => {
  const core = ChromeUtils.importESModule(
    "resource://hune-modules/HuneMemoryCore.mjs",
  );
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const tn = globalThis.HuneI18n?.tn ??
    ((n, one, other) => (n === 1 ? one : other).replace("{n}", n));
  const lang = globalThis.HuneI18n?.lang ?? "en";
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);

  const dark = matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const m = Services.prefs.getStringPref("hune.theme.mode", "system");
    root.setAttribute(
      "hune-theme",
      m === "day" || m === "night" ? m : (dark.matches ? "night" : "day"),
    );
  }
  applyTheme();
  dark.addEventListener("change", applyTheme);
  Services.prefs.addObserver("hune.theme.mode", applyTheme);

  const number = (n, digits) =>
    new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(n);
  const unit = (bytes) => t(bytes >= 1e9 ? "GB" : "MB");
  const amount = (bytes) =>
    number(bytes >= 1e9 ? bytes / 1e9 : bytes / 1e6, bytes >= 1e9 ? 1 : 0);
  // " Go" and " Mo" in French: the unit is a word of the language.
  const mb = (bytes) => `${amount(bytes)} ${unit(bytes)}`;
  const fill = (text, values) =>
    Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), text);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function windows() {
    return [...Services.wm.getEnumerator("navigator:browser")].filter((w) =>
      !w.closed && w.gBrowser
    );
  }
  const allTabs = () => windows().flatMap((w) => [...w.gBrowser.tabs]);
  const self = () =>
    window.browsingContext.top.embedderElement?.ownerDocument?.defaultView
      ?.gBrowser
      ?.getTabForBrowser(window.browsingContext.top.embedderElement);

  async function measure() {
    const info = await ChromeUtils.requestProcInfo();
    const byWindow = new Map(); // outerWindowId -> pid
    const list = [{ pid: info.pid, type: "browser", memory: info.memory ?? 0 }];
    for (const p of info.children ?? []) {
      list.push({ pid: p.pid, type: p.type, memory: p.memory ?? 0 });
      for (const w of p.windows ?? []) byWindow.set(w.outerWindowId, p.pid);
    }
    const total = list.reduce((n, p) => n + p.memory, 0);
    const { parts, tabProcs } = core.splitProcesses(list);
    const rows = allTabs().map((tab) => {
      const browser = tab.linkedBrowser;
      const asleep = tab.hasAttribute("pending") || !browser?.isConnected;
      const pid = asleep ? null : (byWindow.get(browser.outerWindowID) ?? null);
      return {
        tab,
        asleep,
        spaceId: tab.getAttribute("floorpWorkspaceId") ?? "",
        pid: tabProcs.has(pid) ? pid : null,
        // An extension's own page: counted with the extensions.
        inExtensions: pid != null && !tabProcs.has(pid),
      };
    });
    const shares = core.shareMemory(rows, tabProcs);
    rows.forEach((r, i) => r.memory = shares[i]);
    return { total, parts, rows };
  }

  // Memory given back by tabs put to sleep from this page, measured: Hune's
  // whole memory (all processes) just before, and once the pages are gone.
  // Kept on the default branch: for this session only, never saved.
  const GIVEN_PREF = "hune.usage.givenBackMB";
  const defaults = Services.prefs.getDefaultBranch("");
  const givenBack = () => defaults.getIntPref(GIVEN_PREF, 0);
  async function totalMemory() {
    const info = await ChromeUtils.requestProcInfo();
    return (info.memory ?? 0) +
      (info.children ?? []).reduce((sum, p) => sum + (p.memory ?? 0), 0);
  }

  async function sleep(tabs) {
    if (!tabs.length) return;
    const before = await totalMemory();
    const byWin = new Map();
    for (const tab of tabs) {
      const w = tab.ownerDocument.defaultView;
      if (!byWin.has(w)) byWin.set(w, []);
      byWin.get(w).push(tab);
    }
    await Promise.all(
      [...byWin].map(([w, list]) =>
        Promise.resolve(w.gBrowser.explicitUnloadTabs(list)).catch((e) =>
          console.error("[HuneMemory]", e)
        )
      ),
    );
    // Processes give memory back over a moment: measured after 3 s.
    await new Promise((r) => setTimeout(r, 3000));
    const after = await totalMemory();
    const freed = Math.max(0, Math.round((before - after) / 1e6));
    defaults.setIntPref(GIVEN_PREF, givenBack() + freed);
    redraw();
  }

  // Sites that never sleep (Settings > Tabs & spaces), the same list.
  const UNLOAD_PREF = "hune.tabs.autoUnload";
  function readUnload() {
    try {
      return JSON.parse(Services.prefs.getStringPref(UNLOAD_PREF, "{}"));
    } catch (_) {
      return {};
    }
  }
  function hostOf(url) {
    try {
      const u = new URL(url);
      return /^https?:$/.test(u.protocol)
        ? u.hostname.replace(/^www\./, "")
        : "";
    } catch (_) {
      return "";
    }
  }
  function setAwake(host, on) {
    const u = readUnload();
    const list = Array.isArray(u.excludePatterns) ? u.excludePatterns : [];
    u.excludePatterns = on
      ? [...new Set([...list, host])]
      : list.filter((p) => p !== host);
    Services.prefs.setStringPref(UNLOAD_PREF, JSON.stringify(u));
    setTimeout(redraw, 300);
  }

  // Tabs that can go to sleep: not the one shown, not this page, not
  // pinned, playing sound, sharing the screen or kept awake.
  function sleepable(tab, me) {
    return tab !== me && !tab.selected && !tab.pinned &&
      !tab.hasAttribute("pending") && !tab.hasAttribute("soundplaying") &&
      !tab.hasAttribute("sharing") &&
      tab.getAttribute("floorp-auto-unload-excluded") !== "true";
  }

  const MOON =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13 9.6A5.2 5.2 0 0 1 6.4 3a5.2 5.2 0 1 0 6.6 6.6z"/></svg>';
  const SUN =
    '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="2.6"/><path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1"/></svg>';

  function iconButton(svg, tip, onClick) {
    const b = el("button", "ib xs");
    b.type = "button";
    b.innerHTML = svg;
    b.dataset.tip = tip;
    b.setAttribute("aria-label", tip);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  function tabRow(r, awakeList, me) {
    const url = r.tab.linkedBrowser?.currentURI?.spec ?? "";
    const host = hostOf(url);
    // A pinned tab never sleeps; otherwise a site in the list keeps it awake.
    const why = core.awakeReason({
      pinned: r.tab.pinned === true,
      host,
      list: awakeList,
      marked: r.tab.getAttribute("floorp-auto-unload-excluded") === "true",
      never: r.tab.getAttribute("hune-never-sleep") === "true" ||
        r.tab.group?.getAttribute("hune-never-sleep") === "true",
    });
    const kept = why !== null;
    const row = el("div", "row" + (r.asleep ? " asleep" : ""));
    const fav = el("span", "fav");
    if (/^https?:/.test(url)) {
      const img = el("img");
      img.alt = "";
      img.src = `page-icon:${url}`;
      img.addEventListener("error", () => img.remove());
      fav.append(img);
    }
    const main = el("div", "main");
    main.append(el("span", "t", r.tab.label));
    main.tabIndex = 0;
    const open = () => {
      // The row may be up to 5 s old: the tab may be gone.
      if (!r.tab.isConnected || r.tab.closing) return redraw();
      r.tab.ownerDocument.defaultView.focus();
      r.tab.ownerDocument.defaultView.gBrowser.selectedTab = r.tab;
    };
    main.addEventListener("click", open);
    main.addEventListener("keydown", (e) => {
      if (e.key === "Enter") open();
    });
    row.append(fav, main);
    const acts = el("span", "acts");
    if (host && !r.asleep && why !== "pinned" && why !== "marked") {
      acts.append(
        kept
          ? iconButton(
            SUN,
            t("Let this site sleep"),
            () => setAwake(host, false),
          )
          : iconButton(
            SUN,
            t("Keep this site awake"),
            () => setAwake(host, true),
          ),
      );
    }
    if (!r.asleep && !r.tab.selected && r.tab !== me) {
      acts.append(
        iconButton(MOON, t("Put to sleep"), () => void sleep([r.tab])),
      );
    }
    row.append(acts);
    if (r.asleep) row.append(el("span", "tag", t("Asleep")));
    else if (r.tab.hasAttribute("soundplaying")) {
      row.append(el("span", "tag sand", t("Sound")));
    } else if (kept) row.append(el("span", "tag", t("Kept awake")));
    row.append(
      el(
        "span",
        "mb",
        r.asleep || r.inExtensions
          ? ""
          : r.pid == null
          ? t("Built in")
          : mb(r.memory),
      ),
    );
    return row;
  }

  // Each extension's memory, as last measured: the engine's full memory
  // report, about half a second of work, so only when asked.
  let perExtension = null; // Map id -> { own, pages }
  let measuredTime = "";
  // The extensions' process at that time; 0 once one was turned on or off
  // since: what they share is then not known.
  let measuredProcess = 0;
  let measuring = false;

  async function measureExtensions() {
    if (measuring) return;
    measuring = true;
    try {
      await draw();
      const found = core.extensionAttributor(
        WebExtensionPolicy.getActiveExtensions().map((p) => ({
          id: p.id,
          host: p.mozExtensionHostname,
        })),
      );
      const manager = Cc["@mozilla.org/memory-reporter-manager;1"].getService(
        Ci.nsIMemoryReporterManager,
      );
      // Gecko drops a report asked for while another one is being made.
      let timer;
      await new Promise((done, failed) => {
        timer = setTimeout(
          () => failed(new Error("no memory report after 30 s")),
          30_000,
        );
        manager.getReports(
          (process, path, _kind, units, amount) =>
            found.add(process, path, units, amount),
          null,
          done,
          null,
          false,
        );
      }).finally(() => clearTimeout(timer));
      perExtension = found.result();
      measuredProcess = (await measure()).parts.extensions;
      measuredTime = new Intl.DateTimeFormat(lang, { timeStyle: "short" })
        .format(new Date());
    } finally {
      measuring = false;
      redraw();
    }
  }

  const { AddonManager } = ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs",
  );
  // Turned off from this page: its row stays, to turn it back on.
  const turnedOff = new Set();

  // The extensions the user added; Hune's own are part of the shared rest.
  async function userExtensions() {
    const all = await AddonManager.getAddonsByTypes(["extension"]);
    return all.filter((a) =>
      !a.isSystem && !a.isBuiltin && !a.hidden &&
      (a.isActive || turnedOff.has(a.id))
    );
  }

  async function setEnabled(addon, on) {
    if (on) {
      await addon.enable();
      turnedOff.delete(addon.id);
    } else {
      turnedOff.add(addon.id);
      await addon.disable();
      perExtension?.delete(addon.id);
    }
    measuredProcess = 0;
    // The button that has the focus goes with its row.
    document.activeElement?.blur();
    redraw();
  }

  function extensionRow(addon, figure) {
    const off = !addon.isActive;
    const row = el("div", "row" + (off ? " off" : ""));
    row.dataset.id = addon.id;
    const fav = el("span", "fav");
    if (addon.iconURL) {
      const img = el("img");
      img.alt = "";
      img.src = addon.iconURL;
      img.addEventListener("error", () => img.remove());
      fav.append(img);
    }
    const main = el("div", "main");
    main.append(el("span", "t", addon.name));
    row.append(fav, main);
    const flag = off
      ? AddonManager.PERM_CAN_ENABLE
      : AddonManager.PERM_CAN_DISABLE;
    if (addon.permissions & flag) {
      const acts = el("span", "acts");
      const b = el("button", "btn sm quiet", t(off ? "Turn on" : "Turn off"));
      b.type = "button";
      b.addEventListener(
        "click",
        () =>
          void setEnabled(addon, off).catch((e) =>
            console.error("[HuneMemory]", e)
          ),
      );
      acts.append(b);
      row.append(acts);
    }
    if (off) row.append(el("span", "tag", t("Off")));
    else if (figure?.pages >= 5e5) {
      row.append(
        el(
          "span",
          "tag",
          fill(t("{size} more in your pages"), { size: mb(figure.pages) }),
        ),
      );
    }
    const own = !off && figure?.own >= 5e5 ? `≥ ${mb(figure.own)}` : "";
    row.append(el("span", "mb", own));
    return row;
  }

  function extensionsSection(addons, processMemory) {
    const section = el("div");
    section.id = "extensions";
    const head = el("div", "gh");
    const dot = el("span", "dot");
    dot.style.setProperty("--ink", PARTS.extensions);
    head.append(dot, t("Extensions"));
    head.append(
      el(
        "span",
        "mono",
        measuredProcess
          ? `${mb(measuredProcess)} · ${
            fill(t("measured at {time}"), { time: measuredTime })
          }`
          : mb(processMemory),
      ),
      el("span", "sp"),
    );
    const ask = el(
      "button",
      "btn sm quiet",
      t(measuring ? "Measuring…" : "Measure each"),
    );
    ask.type = "button";
    ask.id = "measure-extensions";
    ask.disabled = measuring;
    ask.addEventListener("click", () => {
      ask.blur();
      void measureExtensions().catch((e) => console.error("[HuneMemory]", e));
    });
    head.append(ask);
    const box = el("div", "list");
    const figureOf = (a) => perExtension?.get(a.id);
    const heaviest = [...addons].sort((a, b) =>
      (figureOf(b)?.own ?? 0) - (figureOf(a)?.own ?? 0) ||
      a.name.localeCompare(b.name, lang)
    );
    let counted = 0;
    for (const a of heaviest) {
      const figure = figureOf(a);
      if (a.isActive) counted += figure?.own ?? 0;
      box.append(extensionRow(a, figure));
    }
    if (measuredProcess) {
      const rest = el("div", "row rest");
      const main = el("div", "main");
      main.append(el("span", "t", t("Shared, and built into Hune")));
      rest.append(
        el("span", "fav"),
        main,
        el("span", "mb", mb(Math.max(0, measuredProcess - counted))),
      );
      box.append(rest);
    }
    section.append(head);
    if (box.childElementCount) section.append(box);
    return section;
  }

  // The parts of Hune that are not tabs: neutral, the spaces keep the colour.
  const tone = (share) =>
    `color-mix(in srgb, var(--text) ${share}%, transparent)`;
  const PARTS = {
    interface: tone(60),
    graphics: tone(42),
    extensions: tone(28),
    other: tone(15),
  };

  let measuredAt = 0;
  let draws = 0;

  async function draw() {
    const turn = ++draws;
    const { total, parts, rows } = await measure();
    const addons = await userExtensions();
    // A later draw started while this one was reading: it wins.
    if (turn !== draws) return;
    measuredAt = performance.now();
    tick();
    const { spaces, defaultId } = core.readSpaces(Services.prefs);
    const report = core.buildReport({
      total,
      tabs: rows,
      spaces,
      defaultId,
      parts,
    });
    const named = report.groups.length > 1 || report.groups[0].name;

    const big = $("total");
    big.dataset.bytes = String(total);
    big.textContent = amount(total);
    big.append(el("small", "", unit(total)));

    const what = $("what");
    what.textContent = "";
    const tabsText = tn(report.tabCount, "{n} tab", "{n} tabs");
    what.append(t("All of Hune right now: "));
    if (named) {
      what.append(
        el(
          "b",
          "",
          tn(report.groups.length, "your {n} space", "your {n} spaces"),
        ),
        ", ",
      );
    }
    what.append(`${tabsText}, ${t("the interface and the extensions.")}`);
    const age = el("span", "mono");
    age.id = "age";
    what.append(age);
    tick();

    const stack = $("stack");
    const legend = $("legend");
    stack.textContent = "";
    legend.textContent = "";
    const segments = [
      ...report.groups.map((g, i) => ({
        label: g.name || t("Tabs"),
        bytes: g.memory,
        color: g.color ?? FALLBACK[i % FALLBACK.length],
      })),
      {
        label: t("Interface"),
        bytes: report.interface,
        color: PARTS.interface,
      },
      { label: t("Graphics"), bytes: report.graphics, color: PARTS.graphics },
      {
        label: t("Extensions"),
        bytes: report.extensions,
        color: PARTS.extensions,
      },
      { label: t("Other processes"), bytes: report.other, color: PARTS.other },
    ].filter((s) => s.bytes > 0);
    for (const s of segments) {
      if (s.bytes > 0) {
        const i = el("i");
        i.style.flex = String(s.bytes);
        i.style.background = s.color;
        i.title = `${s.label}: ${mb(s.bytes)}`;
        stack.append(i);
      }
      const item = el("span");
      item.dataset.bytes = String(s.bytes);
      const swatch = el("i");
      swatch.style.background = s.color;
      item.append(swatch, s.label + " ", el("b", "", mb(s.bytes)));
      legend.append(item);
    }

    const given = givenBack();
    $("given").hidden = !given;
    $("given").textContent = fill(
      t("Given back by sleeping tabs since Hune started, measured: {size}"),
      { size: mb(given * 1e6) },
    );

    const awakeList = readUnload().excludePatterns ?? [];
    const me = self();
    const list = $("list");
    list.textContent = "";
    report.groups.forEach((g, i) => {
      const head = el("div", "gh");
      const dot = el("span", "dot");
      dot.style.setProperty("--ink", g.color ?? FALLBACK[i % FALLBACK.length]);
      head.append(dot);
      if (named) head.append(g.name || t("Tabs"));
      const asleepAll = g.tabs.length && !g.awake;
      const count = asleepAll
        ? tn(g.tabs.length, "{n} tab, asleep", "{n} tabs, all asleep")
        : tn(g.tabs.length, "{n} tab", "{n} tabs");
      head.append(
        el(
          "span",
          "mono",
          `${mb(g.memory)} · ${count}`,
        ),
        el("span", "sp"),
      );
      const targets = g.tabs.filter((r) => sleepable(r.tab, me)).map((r) =>
        r.tab
      );
      if (targets.length) {
        const all = el("button", "btn sm quiet", t("Put all to sleep"));
        all.type = "button";
        all.addEventListener("click", () => void sleep(targets));
        head.append(all);
      }
      list.append(head);
      if (g.tabs.length) {
        const box = el("div", "list");
        for (const r of g.tabs) box.append(tabRow(r, awakeList, me));
        list.append(box);
      }
    });
    if (addons.length || report.extensions) {
      list.append(extensionsSection(addons, report.extensions));
    }
  }

  // The colours of the tokens, for spaces that were never given a look.
  const FALLBACK = [
    "var(--sp-sand-ink)",
    "var(--sp-sage-ink)",
    "var(--sp-rose-ink)",
    "var(--sp-dusk-ink)",
  ];

  function tick() {
    const age = $("age");
    if (!age || !measuredAt) return;
    const s = Math.max(0, Math.round((performance.now() - measuredAt) / 1000));
    age.textContent = fill(
      t("measured {n} s ago · updated every 5 s"),
      { n: s },
    );
  }

  $("sleep-others").addEventListener("click", () => {
    const me = self();
    sleep(allTabs().filter((tab) => sleepable(tab, me))).catch((e) =>
      console.error("[HuneMemory]", e)
    );
    setTimeout(redraw, 300);
  });

  const redraw = () => draw().catch((e) => console.error("[HuneMemory]", e));
  redraw();
  // Not while a row has the keyboard focus or the pointer: a redraw
  // would drop the focus or a click. The timers run only while the page is
  // shown: a memory page left in a background tab wakes nothing.
  const list = $("list");
  let timer = 0;
  let ticker = 0;
  const startTimers = () => {
    if (timer) return;
    timer = setInterval(() => {
      if (list.contains(document.activeElement) || list.matches(":hover")) {
        return;
      }
      redraw();
    }, 5000);
    ticker = setInterval(tick, 1000);
  };
  const stopTimers = () => {
    clearInterval(timer);
    clearInterval(ticker);
    timer = ticker = 0;
  };
  const onVisibility = () => {
    if (document.visibilityState !== "visible") return stopTimers();
    redraw();
    startTimers();
  };
  document.addEventListener("visibilitychange", onVisibility);
  if (document.visibilityState === "visible") startTimers();
  addEventListener("unload", () => {
    stopTimers();
    document.removeEventListener("visibilitychange", onVisibility);
    Services.prefs.removeObserver("hune.theme.mode", applyTheme);
  });
})();
