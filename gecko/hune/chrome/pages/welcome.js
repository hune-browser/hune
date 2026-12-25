// SPDX-License-Identifier: MPL-2.0
//
// Hune's first launch (design/refonte/PLAN.md, T8): theme, language,
// import, search engine, ad blocking, first spaces. Opened in a window of
// its own before the first browser window (HuneFirstRun.sys.mjs), or as a
// page (about:welcome, "run it again"). Runs with the system principal: it
// reads and writes prefs and runs Hune's importer (import.js). Every step
// can be skipped; the last one opens Hune.

"use strict";

(() => {
  const DONE_PREF = "hune.onboarding.done";
  const STEP_ORDER = ["theme", "language", "import", "extensions", "search", "adblock", "spaces"];

  const root = document.documentElement;
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const load = (uri) => ChromeUtils.importESModule(uri);
  const firstRun = load("resource://hune-modules/HuneFirstRun.sys.mjs");
  const languages = load("resource://hune-modules/HuneLanguages.sys.mjs");
  const { HuneAdblock, CHOICE_PREF } = load("resource://hune-modules/HuneAdblock.sys.mjs");
  const importCore = load("resource://hune-modules/HuneImportCore.mjs");
  // A first launch, not "run it again" from Settings: a close then makes
  // the spaces of their step, as "Open Hune" would (RC16).
  const firstLaunch = !Services.prefs.getBoolPref(DONE_PREF, false);

  // Its own window (no tab around it) or a page in a tab.
  const inWindow = !window.browsingContext?.isContent;
  root.classList.toggle("in-window", inWindow);

  const steps = [...document.querySelectorAll(".step")];
  const markers = [...document.querySelectorAll(".steps li")];
  // Run again from Settings: the spaces of the tour are the first ones of a
  // profile, they are not asked again (making them would rename the first
  // space and replace what the user has). The step stays in the page,
  // hidden and out of the steps, so its list and button still exist for the
  // code below.
  if (!firstLaunch) {
    const at = steps.findIndex((s) => s.dataset.step === "spaces");
    if (at >= 0) {
      steps[at].hidden = true;
      steps.splice(at, 1);
      STEP_ORDER.splice(STEP_ORDER.indexOf("spaces"), 1);
    }
    const mark = markers.findIndex((li) => li.dataset.for === "spaces");
    if (mark >= 0) {
      markers[mark].remove();
      markers.splice(mark, 1);
    }
  }
  const next = document.getElementById("next");
  const back = document.getElementById("back");
  const skip = document.getElementById("skip");
  const changeSource = document.getElementById("change-source");
  let index = 0;

  // --- theme ------------------------------------------------------------
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const mode = () => Services.prefs.getStringPref("hune.theme.mode", "system");
  function applyTheme() {
    const m = mode();
    const night = m === "night" || (m !== "day" && dark.matches);
    root.setAttribute("hune-theme", night ? "night" : "day");
    // The window's own title bar follows (Windows draws it dark or light).
    root.style.colorScheme = night ? "dark" : "light";
    for (const b of document.querySelectorAll("[data-theme-choice]")) {
      b.setAttribute("aria-checked", String(b.dataset.themeChoice === m));
    }
  }
  applyTheme();
  dark.addEventListener("change", applyTheme);
  const themeObserver = { observe: applyTheme };
  Services.prefs.addObserver("hune.theme.mode", themeObserver);
  addEventListener("unload", () =>
    Services.prefs.removeObserver("hune.theme.mode", themeObserver));
  for (const b of document.querySelectorAll("[data-theme-choice]")) {
    b.addEventListener("click", () =>
      Services.prefs.setStringPref("hune.theme.mode", b.dataset.themeChoice));
  }

  // --- language ---------------------------------------------------------
  // The menus' language and Hune's pages' (HuneLanguages.sys.mjs), applied
  // at once and in place: the page is not reloaded (HuneI18n.setLanguage),
  // so nothing flashes. From the first launch window nothing of the browser
  // is built yet: it opens in that language. As a page, what is not Fluent
  // switches at a restart, offered by the last button.
  const languageBox = document.getElementById("language");
  const osPrefs = Cc["@mozilla.org/intl/ospreferences;1"].getService(
    Ci.mozIOSPreferences,
  );
  const systemBase = String(osPrefs.systemLocales?.[0] ?? "")
    .toLowerCase().split("-")[0];
  function listLanguages() {
    languageBox.replaceChildren();
    for (const [code, name] of globalThis.HuneI18n?.LANGS ?? []) {
      if (!languages.localeOf(code)) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lang";
      b.setAttribute("role", "radio");
      b.dataset.lang = code;
      b.setAttribute("aria-checked", String(code === globalThis.HuneI18n?.lang));
      b.append(name);
      if (code === systemBase) {
        const s = document.createElement("span");
        s.className = "s";
        s.textContent = t("Detected");
        b.append(s);
      }
      const radio = document.createElement("span");
      radio.className = "radio";
      b.append(radio);
      b.addEventListener("click", () => {
        if (b.getAttribute("aria-checked") === "true") return;
        languages.requestLanguage(code);
        globalThis.HuneI18n.setLanguage(code);
        listLanguages();
        languageBox.querySelector(`[data-lang="${code}"]`)?.focus();
        redrawChoices();
        updateButtons();
      });
      languageBox.append(b);
    }
  }
  listLanguages();

  // What the page drew with t() (not translated in place) is drawn again in
  // the new language, unless it holds something the user did.
  function redrawChoices() {
    if (enginesListed) {
      enginesListed = false;
      document.getElementById("engines").replaceChildren();
      if (steps[index].dataset.step === "search") listEngines();
    }
    if (importer && !importing && !importedDone) {
      importer = null;
      document.getElementById("browsers").replaceChildren();
      if (steps[index].dataset.step === "import") listBrowsers();
    }
    retranslateSpaces();
  }

  // --- import -----------------------------------------------------------
  let importer = null;
  // Set once an import has run (the list is then kept through a language
  // change). Back shows its done state and Continue goes on, nothing asks
  // for that import a second time (RC10, A5); another browser chosen after
  // it, or "Change browser" then a tile, asks again (RC16).
  let importedDone = false;
  function listBrowsers() {
    importer ??= globalThis.HuneImport?.mountWelcome(
      document.getElementById("browsers"),
      { onChange: () => updateButtons() },
    ) ?? Promise.resolve(null);
    importer.then(updateButtons);
  }
  const importAction = (c) =>
    importCore.importStepAction({
      sources: c?.sources ?? 0,
      chosen: Boolean(c?.chosen),
      done: Boolean(c?.done),
      ticked: c?.selected?.() ?? [],
    });
  changeSource.addEventListener("click", async () => {
    const c = await importer;
    if (c?.clear()) updateButtons();
  });

  // --- extensions (RC6, A10) --------------------------------------------
  // A mini step after an import that ran: every extension of the chosen
  // browser, the ones Hune can bring ticked (import.js, extensionList).
  // Shown only when the import found some. The ticked ones install when
  // the user goes on, in the background (HuneImportExtensions.queue).
  let extensionRows = [];
  let extensionPick = null;
  async function prepareExtensions() {
    extensionRows = [];
    extensionPick = null;
    try {
      const c = await importer;
      extensionRows = (await c?.extensions?.()) ?? [];
    } catch (e) {
      console.error("[HuneWelcome] extensions", e);
    }
    if (!extensionRows.length) return;
    const c = await importer;
    extensionPick = c.drawExtensions(
      document.getElementById("extensions"),
      extensionRows,
      () => updateButtons(),
    );
  }
  const stepAvailable = (i) =>
    steps[i]?.dataset.step !== "extensions" || extensionRows.length > 0;
  function nextIndex(from, dir) {
    let i = from + dir;
    while (i > 0 && i < steps.length - 1 && !stepAvailable(i)) i += dir;
    return i;
  }

  // --- search engine ----------------------------------------------------
  // Hune's default (policies.json), the one shown as recommended. Each
  // engine's own icon, from the search service, else from the engine's own
  // site (nothing in the package).
  const RECOMMENDED_ENGINE = "DuckDuckGo";
  const ENGINE_NOTES = {
    "DuckDuckGo": "Does not follow you",
    "Qwant": "Hosted in Europe",
    "Ecosia": "Plants trees",
    "Brave": "Independent index",
    "Brave Search": "Independent index",
    "Startpage": "Google results, privately",
    "Wikipedia (en)": "To search the encyclopedia",
  };
  function imageLoads(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0);
      img.onerror = () => resolve(false);
      img.src = url;
      setTimeout(() => resolve(false), 4000);
    });
  }
  async function engineIcon(engine) {
    const packaged = globalThis.HuneEngineIcons?.urlFor(engine);
    if (packaged) return packaged;
    try {
      const url = await engine.getIconURL?.(32);
      if (url && await imageLoads(url)) return url;
    } catch (_) { /* the engine's own site, then the letter */ }
    return firstRun.fetchEngineIcon(engine.searchURLWithNoTerms?.prePath);
  }
  let enginesListed = false;
  async function listEngines() {
    if (enginesListed) return;
    enginesListed = true;
    const box = document.getElementById("engines");
    try {
      // Firefox 161 dropped Services.search; the service is a module export.
      const search = Services.search ?? load(
        "moz-src:///toolkit/components/search/SearchService.sys.mjs",
      ).SearchService;
      await search.init?.();
      const engines = await search.getVisibleEngines();
      const current = await search.getDefault();
      for (const engine of engines) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "engine";
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", String(engine.name === current.name));
        // The engine's name is the first text of its tile (the QA run reads it).
        const name = document.createElement("span");
        name.className = "name";
        name.append(engine.name);
        if (engine.name === RECOMMENDED_ENGINE) {
          const badge = document.createElement("span");
          badge.className = "tag ok recommended";
          badge.textContent = t("Recommended");
          name.append(badge);
        }
        const note = ENGINE_NOTES[engine.name] ??
          (/^Wikip/.test(engine.name) ? "To search the encyclopedia" : "");
        if (note) {
          const small = document.createElement("small");
          small.textContent = t(note);
          name.append(small);
        }
        const logo = document.createElement("span");
        logo.className = "logo blank";
        logo.textContent = engine.name.slice(0, 1);
        b.append(name, logo);
        engineIcon(engine).then((url) => {
          if (!url) return;
          const img = document.createElement("img");
          img.alt = "";
          img.src = url;
          // A packaged mark fills the plate; a site's own icon sits inside it.
          img.classList.toggle("packaged", url.startsWith("chrome://hune-pages/"));
          logo.className = "logo";
          logo.replaceChildren(img);
        }).catch(() => { /* the letter stays */ });
        const radio = document.createElement("span");
        radio.className = "radio";
        b.append(radio);
        b.addEventListener("click", async () => {
          await search.setDefault(
            engine,
            search.CHANGE_REASON?.USER ?? Ci.nsISearchService?.CHANGE_REASON_USER ?? 1,
          );
          for (const o of box.children) {
            o.setAttribute("aria-checked", String(o === b));
          }
        });
        box.append(b);
      }
    } catch (e) {
      console.error("[HuneWelcome] engines", e);
    }
  }

  // --- ad blocking and tracking -----------------------------------------
  // uBlock Origin: ticked by default on a new profile; when run again the
  // box shows what is installed. Applied when Hune opens (the last button),
  // by HuneAdblock.sys.mjs, so the download goes on after this window.
  // Strict tracking protection and cookie banners apply at once.
  const adblockBox = document.getElementById("adblock");
  const adblockFailed = document.getElementById("adblock-failed");
  const adblockReady = HuneAdblock.state().then((state) => {
    adblockBox.checked = state === "on" || state === "installing" ||
      (state === "missing" &&
        Services.prefs.getStringPref(CHOICE_PREF, "") !== "off");
    // A failure from an earlier run stays visible; ticked, the box tries again.
    if (state !== "on" && state !== "installing" && HuneAdblock.failed()) {
      adblockFailed.textContent = t("Could not install. Check the connection and try again.");
      adblockFailed.hidden = false;
    }
  }).catch((e) => console.error("[HuneWelcome] ad blocker", e));
  async function applyAdblock() {
    await adblockReady;
    HuneAdblock.set(adblockBox.checked).catch(() => {
      /* logged by the module; settings show the switch off */
    });
  }

  // Hune's own blocker (HuneBlocker.sys.mjs, the same switch as Settings).
  const { HuneBlocker } = load("resource://hune-modules/HuneBlocker.sys.mjs");
  // Its lists are downloaded once this step was seen, or the tour closed.
  addEventListener("unload", () => HuneBlocker.toured());
  const BLOCKER_PREF = "hune.blocker.enabled";
  const blockerBox = document.getElementById("blocker");
  blockerBox.checked = Services.prefs.getBoolPref(BLOCKER_PREF, true);
  blockerBox.addEventListener("change", () =>
    Services.prefs.setBoolPref(BLOCKER_PREF, blockerBox.checked));

  // The category as Firefox's settings switch it (the same calls as
  // hune-privacy's first strict choice, which then stays out of the way).
  const CATEGORY_PREF = "browser.contentblocking.category";
  const strictBox = document.getElementById("strict");
  // On a new profile Firefox may still read "standard" until hune-privacy
  // has chosen strict, in the first browser window.
  strictBox.checked = Services.prefs.getStringPref(CATEGORY_PREF, "") === "strict" ||
    !Services.prefs.getBoolPref("hune.privacy.strictApplied", false);
  strictBox.addEventListener("change", () => {
    const category = strictBox.checked ? "strict" : "standard";
    try {
      const { ContentBlockingPrefs } = load(
        "moz-src:///browser/components/protections/ContentBlockingPrefs.sys.mjs",
      );
      ContentBlockingPrefs.setPrefExpectations();
      ContentBlockingPrefs.switchingCategory = true;
      try {
        ContentBlockingPrefs.setPrefsToCategory(category, false, true);
      } finally {
        ContentBlockingPrefs.switchingCategory = false;
      }
    } catch (e) {
      console.error("[HuneWelcome] tracking protection", e);
    }
    Services.prefs.setStringPref(CATEGORY_PREF, category);
    Services.prefs.setBoolPref("hune.privacy.strictApplied", true);
  });

  // Hune's own banner hiding (hune-privacy, the same switch as Settings).
  const BANNERS_PREF = "hune.cookies.hideBanners";
  const bannerBox = document.getElementById("cookie-banners");
  bannerBox.checked = Services.prefs.getBoolPref(BANNERS_PREF, true);
  bannerBox.addEventListener("change", () =>
    Services.prefs.setBoolPref(BANNERS_PREF, bannerBox.checked));

  // The primary password: offered, never set for the user.
  const primarySet = document.getElementById("primary-set");
  const drawPrimary = () => {
    const on = globalThis.HunePrimaryPassword.isSet();
    primarySet.hidden = on;
    document.getElementById("primary-state").textContent = on ? t("On") : "";
  };
  primarySet.addEventListener("click", () => globalThis.HunePrimaryPassword.ask("set", drawPrimary));
  drawPrimary();

  // --- spaces -----------------------------------------------------------
  // One card per space: a badge (its colour and icon, opening a small
  // picker), its name as plain text, a pencil that opens the name for
  // editing (Enter, Escape or leaving the field closes it), a remove button.
  // A card is never a field until the pencil or the name is pressed; a name
  // that matches a purpose gets its look in the browser (hune-spaces,
  // looks.ts) unless a colour or icon was chosen here. The result is made
  // by hune-spaces when Hune opens (HuneFirstRun.setupSpaces).
  const SPACE_IDEAS = [
    ["Personal", "dusk", "home"],
    ["Work", "sky", "briefcase"],
    ["Studies", "violet", "book"],
  ];
  const COLOR_KEYS = Object.keys(firstRun.SPACE_COLORS);
  const ICON_KEYS = Object.keys(firstRun.SPACE_ICONS);
  const spacesBox = document.getElementById("spaces");
  const spaceAdd = document.getElementById("space-add");
  const NS = "http://www.w3.org/2000/svg";
  const svgIcon = (d, cls = "i") => {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", cls);
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
    return svg;
  };
  const smallIcon = (d) => {
    const svg = svgIcon(d, "i s14");
    svg.setAttribute("viewBox", "0 0 16 16");
    return svg;
  };
  const PENCIL = "M11 2.5l2.5 2.5L6 12.5 3 13l.5-3z";
  const CROSS = "M4 4l8 8M12 4l-8 8";

  let spacesTouched = false;
  let lookPopup = null;

  function closeLook(refocus) {
    if (!lookPopup) return;
    const { el, badge } = lookPopup;
    lookPopup = null;
    el.remove();
    badge.setAttribute("aria-expanded", "false");
    if (refocus) badge.focus();
  }
  addEventListener("pointerdown", (e) => {
    if (lookPopup && !lookPopup.el.contains(e.target) && !lookPopup.badge.contains(e.target)) {
      closeLook(false);
    }
  }, true);
  addEventListener("resize", () => closeLook(false));

  function paintBadge(row) {
    row.el.style.setProperty("--sp", firstRun.spaceColorValue(row.color));
    row.badge.replaceChildren(svgIcon(firstRun.SPACE_ICONS[row.icon]));
  }

  function openLook(row) {
    if (lookPopup?.row === row) {
      closeLook(true);
      return;
    }
    closeLook(false);
    const el = document.createElement("div");
    el.className = "splook";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", t("Colour and icon"));
    const colors = document.createElement("div");
    colors.className = "splook-colors";
    colors.setAttribute("role", "radiogroup");
    colors.setAttribute("aria-label", t("Colour"));
    for (const key of COLOR_KEYS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.dataset.color = key;
      b.style.setProperty("--sw", firstRun.SPACE_COLORS[key]);
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", t(key[0].toUpperCase() + key.slice(1)));
      b.setAttribute("aria-checked", String(key === row.color));
      b.addEventListener("click", () => {
        row.color = key;
        spacesTouched = true;
        paintBadge(row);
        for (const o of colors.children) {
          o.setAttribute("aria-checked", String(o === b));
        }
      });
      colors.append(b);
    }
    // A free colour (RC6, A7): any exact colour, beside the eight.
    const free = document.createElement("label");
    free.className = "swatch free";
    free.title = t("Another colour");
    const freeInput = document.createElement("input");
    freeInput.type = "color";
    freeInput.setAttribute("aria-label", t("Another colour"));
    const custom = /^#[0-9a-f]{6}$/i.test(row.color);
    freeInput.value = custom ? row.color : firstRun.spaceColorValue(row.color);
    free.setAttribute("aria-checked", String(custom));
    if (custom) free.style.setProperty("--sw", row.color);
    freeInput.addEventListener("input", () => {
      row.color = freeInput.value.toLowerCase();
      spacesTouched = true;
      paintBadge(row);
      free.style.setProperty("--sw", row.color);
      for (const o of colors.children) {
        o.setAttribute("aria-checked", String(o === free));
      }
    });
    free.append(freeInput);
    colors.append(free);
    const icons = document.createElement("div");
    icons.className = "splook-icons";
    icons.setAttribute("role", "radiogroup");
    icons.setAttribute("aria-label", t("Icon"));
    for (const key of ICON_KEYS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pick";
      b.dataset.icon = key;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", key);
      b.setAttribute("aria-checked", String(key === row.icon));
      b.append(svgIcon(firstRun.SPACE_ICONS[key]));
      b.addEventListener("click", () => {
        row.icon = key;
        spacesTouched = true;
        paintBadge(row);
        for (const o of icons.children) {
          o.setAttribute("aria-checked", String(o === b));
        }
      });
      icons.append(b);
    }
    el.append(colors, icons);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        closeLook(true);
      }
    });
    document.body.append(el);
    const r = row.badge.getBoundingClientRect();
    const width = el.offsetWidth;
    const left = root.dir === "rtl" ? r.right - width : r.left;
    el.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, left))}px`;
    const below = r.bottom + 6;
    el.style.top = `${below + el.offsetHeight > innerHeight - 8
      ? Math.max(8, r.top - el.offsetHeight - 6)
      : below}px`;
    row.badge.setAttribute("aria-expanded", "true");
    lookPopup = { el, badge: row.badge, row };
    (colors.querySelector('[aria-checked="true"]') ?? colors.firstChild).focus();
  }

  const spaceRows = [];

  function addSpace(name, color, icon, nameKey = null) {
    const li = document.createElement("li");
    li.className = "sprow";
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "spbadge";
    badge.setAttribute("aria-haspopup", "dialog");
    badge.setAttribute("aria-expanded", "false");
    badge.setAttribute("aria-label", t("Change colour and icon"));
    const field = document.createElement("div");
    field.className = "spname";
    const input = document.createElement("input");
    input.maxLength = 40;
    input.value = name;
    input.readOnly = true;
    input.placeholder = t("Name");
    input.setAttribute("aria-label", t("Space name"));
    field.append(input);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "spedit";
    edit.setAttribute("aria-label", t("Rename this space"));
    edit.append(smallIcon(PENCIL));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "spdel";
    del.setAttribute("aria-label", t("Remove this space"));
    del.append(smallIcon(CROSS));
    li.append(badge, field, edit, del);
    const row = { el: li, badge, input, color, icon, nameKey, shown: name };
    const setEditing = (on) => {
      input.readOnly = !on;
      li.classList.toggle("editing", on);
      // The pencil keeps its place (hidden by CSS, not removed): the card
      // and the grid do not move while a name is edited (RC6, A6).
      edit.tabIndex = on ? -1 : 0;
      if (on) {
        input.focus({ preventScroll: true });
        input.select();
      }
    };
    row.edit = setEditing;
    row.pencil = edit;
    input.addEventListener("click", () => {
      if (input.readOnly) setEditing(true);
    });
    edit.addEventListener("click", () => setEditing(true));
    input.addEventListener("blur", () => {
      if (!input.readOnly) setEditing(false);
    });
    paintBadge(row);
    badge.addEventListener("click", () => openLook(row));
    input.addEventListener("input", () => {
      spacesTouched = true;
      row.nameKey = null;
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setEditing(false);
        edit.focus();
      }
    });
    del.addEventListener("click", () => {
      spacesTouched = true;
      closeLook(false);
      spaceRows.splice(spaceRows.indexOf(row), 1);
      li.remove();
      spaceAdd.hidden = false;
      (spaceRows.at(-1)?.pencil ?? spaceAdd).focus();
    });
    spaceRows.push(row);
    spacesBox.append(li);
    if (spaceRows.length >= firstRun.MAX_SPACES) spaceAdd.hidden = true;
    return row;
  }

  for (const [name, color, icon] of SPACE_IDEAS.slice(0, 2)) {
    addSpace(t(name), color, icon, name);
  }
  spaceAdd.addEventListener("click", () => {
    spacesTouched = true;
    const n = spaceRows.length;
    const idea = SPACE_IDEAS.find(([name]) =>
      !spaceRows.some((r) => r.nameKey === name || r.input.value === t(name))
    );
    const row = idea
      ? addSpace(t(idea[0]), idea[1], idea[2], idea[0])
      : addSpace("", COLOR_KEYS[n % COLOR_KEYS.length], ICON_KEYS[(n * 3) % ICON_KEYS.length]);
    // A new card opens on its name.
    row.edit(true);
  });

  // Rows still showing their suggested name follow a language change.
  function retranslateSpaces() {
    for (const row of spaceRows) {
      if (!row.nameKey || row.input.value !== row.shown) continue;
      row.shown = t(row.nameKey);
      row.input.value = row.shown;
    }
    for (const row of spaceRows) {
      row.input.placeholder = t("Name");
    }
  }

  function applySpaces() {
    const specs = firstRun.spaceSpecs(spaceRows.map((r) => ({
      name: r.input.value,
      color: r.color,
      icon: r.icon,
    })));
    // In the browser window now, or once it has opened.
    firstRun.setupSpaces(specs);
  }

  // --- navigation -------------------------------------------------------
  const CHECK =
    '<svg class="i s14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  function enter(step) {
    if (step.dataset.step === "import") listBrowsers();
    if (step.dataset.step === "search") listEngines();
  }

  function updateButtons() {
    const name = steps[index].dataset.step;
    const last = index === steps.length - 1;
    back.hidden = index === 0;
    skip.hidden = last;
    // Shown once the import step knows a browser is chosen.
    changeSource.hidden = true;
    next.textContent = t(
      last
        ? (!inWindow && languages.restartNeeded() ? "Restart Hune" : "Open Hune")
        : "Continue",
    );
    if (name === "extensions") {
      next.textContent = t(extensionPick?.toInstall().length ? "Install and continue" : "Continue");
    }
    if (name === "import") {
      importer?.then((c) => {
        if (steps[index].dataset.step !== "import") return;
        next.textContent = t(importAction(c) === "import" ? "Import and continue" : "Continue");
        changeSource.hidden = !c?.chosen || importing;
      });
    }
  }

  function show(i) {
    closeLook(false);
    if (steps[index].dataset.step === "adblock") HuneBlocker.toured();
    index = Math.max(0, Math.min(steps.length - 1, i));
    steps.forEach((s, n) => {
      s.hidden = n !== index;
    });
    // The Extensions step is a part of Import: its marker stays Import's.
    const shownStep = steps[index].dataset.step === "extensions" ? "import" : steps[index].dataset.step;
    const at = markers.findIndex((li) => li.dataset.for === shownStep);
    markers.forEach((li, n) => {
      li.classList.toggle("done", n < at);
      const mark = li.querySelector(".n");
      if (n < at) mark.innerHTML = CHECK;
      else mark.textContent = String(n + 1);
      if (n === at) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    enter(steps[index]);
    updateButtons();
    steps[index].querySelector("h1")?.focus?.();
  }

  // The window's own close button (HuneFirstRun.closePlan): what "Open Hune"
  // does, at any step (RC16): the choices made stay, uBlock Origin follows
  // its box, the spaces of their step are made on a first launch; nothing
  // is imported without its button. During an import it closes once the
  // import is done, or stops it.
  let importing = false;
  let closing = false;
  let closeAfterImport = false;
  function planClose(stillImporting) {
    return firstRun.closePlan({
      importing: stillImporting,
      adblockTicked: adblockBox.checked,
      firstRun: firstLaunch,
    });
  }
  async function closeWith(plan) {
    closing = true;
    if (plan.spaces) applySpaces();
    Services.prefs.setBoolPref(DONE_PREF, true);
    await adblockReady;
    HuneAdblock.set(plan.adblock).catch(() => {
      /* logged by the module; settings show the switch off */
    });
    window.close();
  }
  if (inWindow) {
    addEventListener("close", (e) => {
      if (closing) return;
      e.preventDefault();
      if (closeAfterImport) return;
      if (!planClose(importing).ask) {
        closeWith(planClose(false));
        return;
      }
      const p = Services.prompt;
      const flags = p.BUTTON_POS_0 * p.BUTTON_TITLE_IS_STRING +
        p.BUTTON_POS_1 * p.BUTTON_TITLE_IS_STRING + p.BUTTON_POS_1_DEFAULT;
      // Escape answers the second button: wait, the safe one.
      const stop = p.confirmEx(
        window,
        t("Import in progress"),
        t("Hune is still importing. What came in so far stays."),
        flags,
        t("Stop and close"),
        t("Close when it is done"),
        null,
        null,
        {},
      ) === 0;
      if (stop) closeWith(planClose(false));
      else closeAfterImport = true;
    });
  }

  async function finish() {
    next.disabled = true;
    closing = true;
    if (planClose(false).spaces) applySpaces();
    Services.prefs.setBoolPref(DONE_PREF, true);
    await applyAdblock();
    if (inWindow) {
      window.close();
    } else if (languages.restartNeeded()) {
      languages.restart();
    } else {
      location.href = "about:newtab";
    }
  }

  async function forward() {
    const name = steps[index].dataset.step;
    if (name === "extensions") {
      const ids = extensionPick?.toInstall() ?? [];
      if (ids.length) {
        load("resource://hune-modules/HuneImportExtensions.sys.mjs")
          .HuneImportExtensions.queue(ids)
          .catch((e) => console.error("[HuneWelcome] extensions", e));
      }
    }
    if (name === "import" && importer) {
      const c = await importer;
      if (importAction(c) === "import") {
        next.disabled = true;
        changeSource.hidden = true;
        importing = true;
        try {
          await c.run();
          importing = false;
          await prepareExtensions();
          if (closeAfterImport) {
            closeWith(planClose(false));
            return;
          }
          if (c.done) importedDone = true;
          // A moment to see what came in. The icons need no wait: their
          // pass goes on by itself.
          await new Promise((r) => setTimeout(r, 700));
        } finally {
          importing = false;
          next.disabled = false;
        }
      }
    }
    if (index === steps.length - 1) finish();
    else show(nextIndex(index, 1));
  }

  next.addEventListener("click", forward);
  back.addEventListener("click", () => show(nextIndex(index, -1)));
  skip.addEventListener("click", () => show(nextIndex(index, 1)));
  // Arrows move between steps, outside fields and lists, without
  // modifiers (Alt+Left is Back), in the reading direction (Arabic: right
  // to left), and never past the last step (its button opens Hune).
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
      return;
    }
    if (e.target.closest?.("input, select, textarea, [contenteditable], [role=radiogroup], [role=listbox], [aria-haspopup], .splook")) {
      return;
    }
    const rtl = root.dir === "rtl";
    const forwardKey = rtl ? "ArrowLeft" : "ArrowRight";
    const backwardKey = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === forwardKey && index < steps.length - 1) skip.click();
    if (e.key === backwardKey && index > 0) back.click();
  });

  // ?step=<name> opens a given step (tests, links).
  const wanted = new URLSearchParams(location.search).get("step");
  show(Math.max(0, STEP_ORDER.indexOf(wanted ?? "")));
})();
