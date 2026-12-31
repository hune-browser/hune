// SPDX-License-Identifier: MPL-2.0
//
// Hune new tab page. Runs with the system principal (it is registered as
// about:newtab and about:home by NoranekoStartup.sys.mts), so it reads the
// default search engine and the most visited sites directly, with no
// network request of its own. The
// one exception is the weather, off by default: once turned on, the city
// typed by the user is sent to Open-Meteo (no key, no account), at most
// every 30 minutes. What shows (clock and greeting, recent links, the tasks
// button) is chosen in the panel at the bottom right and in Settings >
// Appearance > New tab (hune.newtab.* prefs).
//
// The background (Settings > Wallpaper, hune.newtab.background*) is Hune's
// deserts (day, night, night with the orange horizon), a colour, a gradient, a photo of the photo pack
// (hune/chrome/modules/HuneWallpaper.sys.mjs), or an image the user picked:
// that one is copied into the profile and read back from there, never sent
// anywhere. A change in Settings shows here at once.

"use strict";

(() => {
  const root = document.documentElement;
  const hasServices = typeof Services !== "undefined";
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const lang = globalThis.HuneI18n?.lang ?? "en";
  const $ = (id) => document.getElementById(id);

  const pref = {
    bool(name, fallback) {
      try {
        return hasServices ? Services.prefs.getBoolPref(name, fallback) : fallback;
      } catch (_) {
        return fallback;
      }
    },
    str(name, fallback = "") {
      try {
        return hasServices ? Services.prefs.getStringPref(name, fallback) : fallback;
      } catch (_) {
        return fallback;
      }
    },
  };
  const SHOW = {
    "hune.newtab.clock": true,
    "hune.newtab.frequent": true,
    "hune.newtab.tasks": true,
    "hune.newtab.weather": false,
  };
  const shows = (name) => pref.bool(name, SHOW[name]);

  // Theme: hune.theme.mode = system | day | night (same pref as the chrome).
  const dark = matchMedia("(prefers-color-scheme: dark)");
  // A free colour picked as wallpaper takes the theme whose text reads on it.
  let inkTheme = null;
  // The night picture with the orange horizon (Settings > New tab).
  const applyGlow = () =>
    root.setAttribute("hune-glow", pref.bool("hune.newtab.glow", true) ? "on" : "off");
  applyGlow();
  function applyTheme() {
    const mode = pref.str("hune.theme.mode", "system");
    const theme = mode === "day" || mode === "night"
      ? mode
      : (dark.matches ? "night" : "day");
    root.setAttribute("hune-theme", inkTheme ?? theme);
    // The theme the window is in, apart from the one the ink needs (accents).
    root.setAttribute("hune-ui", theme);
  }
  applyTheme();
  dark.addEventListener("change", applyTheme);
  if (hasServices) {
    const observer = { observe: applyTheme };
    const glow = { observe: applyGlow };
    Services.prefs.addObserver("hune.theme.mode", observer);
    Services.prefs.addObserver("hune.newtab.glow", glow);
    addEventListener("unload", () => {
      Services.prefs.removeObserver("hune.theme.mode", observer);
      Services.prefs.removeObserver("hune.newtab.glow", glow);
    });
  }

  // The browser window this page is shown in (null outside a tab).
  function chromeWindow() {
    try {
      return window.browsingContext?.topChromeWindow ?? null;
    } catch (_) {
      return null;
    }
  }

  // ---------------------------------------------------------- greeting, clock

  const hour = new Date().getHours();
  $("greeting").textContent = `${t(hour < 5
    ? "Good night"
    : hour < 12
    ? "Good morning"
    : hour < 18
    ? "Good afternoon"
    : "Good evening")},`;

  function tick() {
    const now = new Date();
    $("time").textContent = now.toLocaleTimeString(lang, {
      hour: "numeric",
      minute: "2-digit",
    });
    $("time").dateTime = now.toISOString();
    $("date").textContent = now.toLocaleDateString(lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    // Next minute, on the minute.
    setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()));
  }
  tick();

  // ---------------------------------------------------------- search

  // An address opens directly, anything else goes to the default engine
  // (DuckDuckGo unless the user changed it).
  const form = $("search");
  const input = $("q");
  function looksLikeAddress(text) {
    if (/\s/.test(text)) return false;
    if (/^[a-z][a-z0-9+.-]*:\/?\//i.test(text) || /^about:/i.test(text)) return true;
    const m = /^(localhost|[\w-]+(?:\.[\w-]+)+)(:\d+)?(\/.*)?$/i.exec(text);
    if (!m) return false;
    const host = m[1];
    if (host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
    // "node.js" or "v2.0" are searches: the name must end in a real suffix.
    try {
      return Services.eTLD.hasKnownPublicSuffixFromHost(host);
    } catch (_) {
      return /\.[a-z]{2,}$/i.test(host);
    }
  }
  // hune://name/section opens the page's about: address. Same routes as
  // browser-features/chrome/common/hune-pages/url.ts (the address bar);
  // hune/routes_test.ts checks that they agree.
  const HUNE_PAGES = {
    settings: "about:settings",
    history: "about:history",
    bookmarks: "about:bookmarks",
    downloads: "about:hune-downloads",
    passwords: "about:hune-passwords",
    extensions: "about:hune-extensions",
    memory: "about:usage",
    feedback: "about:hune-feedback",
    config: "about:config",
    translations: "about:translations",
    test: "about:hune-test",
    whatsnew: "about:whatsnew",
    newtab: "about:newtab",
    welcome: "about:welcome",
    hub: "about:settings",
  };
  async function target(text) {
    const hune =
      /^hune:\/{0,2}([a-z-]+)((?:\/[\w-]+)*)\/?(\?[^#\s]*)?(#\S*)?$/i.exec(
        text,
      );
    const name = hune?.[1].toLowerCase();
    const page = name && Object.hasOwn(HUNE_PAGES, name) && HUNE_PAGES[name];
    if (page) {
      const section = hune[2].slice(1).toLowerCase();
      return page + (hune[3] ?? "") + (section ? `#${section}` : hune[4] ?? "");
    }
    if (looksLikeAddress(text)) {
      return /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^localhost:/i.test(text)
        ? text
        : `https://${text}`;
    }
    try {
      // Firefox 161 dropped Services.search; the service is a module export.
      const search = Services.search ?? ChromeUtils.importESModule(
        "moz-src:///toolkit/components/search/SearchService.sys.mjs",
      ).SearchService;
      await search.init?.();
      const engine = await search.getDefault();
      return engine.getSubmission(text).uri.spec;
    } catch (_) {
      return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
    }
  }
  // The field says which engine it searches with, and shows its icon.
  async function showEngine() {
    if (!hasServices) return;
    try {
      const search = Services.search ?? ChromeUtils.importESModule(
        "moz-src:///toolkit/components/search/SearchService.sys.mjs",
      ).SearchService;
      await search.init?.();
      const engine = await search.getDefault();
      const label = t("Search with {engine} or enter an address")
        .replace("{engine}", engine.name);
      input.placeholder = label;
      input.setAttribute("aria-label", label);
      const url = globalThis.HuneEngineIcons?.urlFor(engine) ??
        await engine.getIconURL?.(32);
      if (url) {
        const img = $("engine-icon");
        img.onload = () => {
          img.hidden = false;
          $("engine-glass").setAttribute("hidden", "");
        };
        img.classList.toggle("packaged", url.startsWith("chrome://hune-pages/"));
        img.src = url;
      }
    } catch (e) {
      console.error("[HuneNewTab] engine", e);
    }
  }
  showEngine();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text) location.href = await target(text);
  });
  // Ctrl+T's launcher keeps the focus in the address bar; otherwise the
  // page's own field takes it.
  const win = chromeWindow();
  if (!win?.document.documentElement.hasAttribute("hune-launcher")) {
    input.focus();
  }

  // ---------------------------------------------------------- lists

  function host(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (_) {
      return url;
    }
  }
  // RC10 (E4): the tabs' rule for icons at night (hune-tabs/icons.ts, the
  // same formula and threshold; icon_plate_test.ts keeps them equal): a
  // light plate only under an icon too dark to read and with no light glyph
  // (#159: a dark disc with a white triangle needs none).
  const DARK_ICON = 0.22;
  const LIGHT_PIXEL = 0.5;
  const LIGHT_SHARE = 0.06;
  function iconLightness(data) {
    let sum = 0;
    let weight = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a < 0.2) continue;
      const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) /
        255;
      sum += l * a;
      weight += a;
    }
    return weight ? sum / weight : null;
  }
  function iconLightShare(data) {
    let light = 0;
    let weight = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a < 0.2) continue;
      const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) /
        255;
      if (l >= LIGHT_PIXEL) light += a;
      weight += a;
    }
    return weight ? light / weight : 0;
  }
  function darkIcon(data) {
    const l = iconLightness(data);
    return l !== null && l < DARK_ICON && iconLightShare(data) < LIGHT_SHARE;
  }
  // #408: and by day an ink plate under an icon too light to read.
  const LIGHT_ICON = 0.8;
  function lightIcon(data) {
    const l = iconLightness(data);
    return l !== null && l > LIGHT_ICON &&
      iconLightShare(data) > 1 - LIGHT_SHARE;
  }
  async function markDark(img, url) {
    try {
      // No icon stored: page-icon: draws Firefox's globe, in the text
      // colour on the page, never too dark.
      if (hasServices) {
        const { PlacesUtils } = ChromeUtils.importESModule(
          "resource://gre/modules/PlacesUtils.sys.mjs",
        );
        const stored = (page) =>
          PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(page));
        if (!await stored(url)) {
          // page-icon: does not look under the site's other addresses
          // (www or not), where the address list does (#408).
          if (!img.src.startsWith("page-icon:")) return mark(img);
          const { siteForms } = ChromeUtils.importESModule(
            "resource://hune-modules/HuneTopSiteIcons.sys.mjs",
          );
          for (const form of siteForms(url)) {
            const found = await stored(form);
            if (found) {
              img.src = found.dataURI.spec;
              return;
            }
          }
          return;
        }
      }
      mark(img);
    } catch (_) {
      // An icon that cannot be read: no plate.
    }
  }
  function mark(img) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      img.toggleAttribute("hune-dark-icon", darkIcon(data));
      img.toggleAttribute("hune-light-icon", lightIcon(data));
    } catch (_) {
      // An icon that cannot be read: no plate.
    }
  }
  const FALLBACK_ICON = "chrome://hune-pages/content/favicon.svg";
  function icon(url) {
    const img = document.createElement("img");
    img.alt = "";
    img.onload = () => {
      if (img.src !== FALLBACK_ICON) markDark(img, url);
    };
    img.src = `page-icon:${url}`;
    img.onerror = () => {
      img.removeAttribute("hune-dark-icon");
      img.src = FALLBACK_ICON;
    };
    return img;
  }

  // The links under the search field: at most five, from local history and
  // bookmarks (frecency), one per site. Nothing sponsored, nothing pinned by
  // default. With none yet (a fresh install) the row is not drawn at all.
  const MAX_LINKS = 5;
  async function topSites() {
    if (!hasServices) return [];
    const { NewTabUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/NewTabUtils.sys.mjs",
    );
    const { PlacesUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/PlacesUtils.sys.mjs",
    );
    // A page visited a minute ago has no frecency until Places recalculates
    // it (-1): do a chunk now, or the row stays empty for a while. Firefox's
    // own cut-off is a page visited 7 times in 30 days; a browser that was
    // just installed, or opened a few sites today, shows them from the first
    // visit (v0.9 RC2 test, defect G: five pages visited, no link).
    Cc["@mozilla.org/places/frecency-recalculator;1"].getService(Ci.nsIObserver)
      .wrappedJSObject.recalculateSomeFrecencies();
    const links = await NewTabUtils.activityStreamLinks.getTopSites({
      numItems: MAX_LINKS,
      includeFavicon: false,
      onePerDomain: true,
      topsiteFrecency: PlacesUtils.history.pageFrecencyThreshold(30, 1, false),
    });
    return (links || []).filter((l) => /^https?:/.test(l.url)).slice(0, MAX_LINKS);
  }
  let frequentTurn = 0;
  async function drawFrequent() {
    const myTurn = ++frequentTurn;
    const block = $("frequent-block");
    const list = $("sites");
    if (!shows("hune.newtab.frequent")) {
      block.hidden = true;
      list.textContent = "";
      return;
    }
    const links = await topSites();
    // A newer draw started while this one waited: it draws, not this one.
    if (myTurn !== frequentTurn) return;
    list.textContent = "";
    for (const link of links) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = link.url;
      a.title = link.url;
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = link.title || host(link.url);
      a.append(icon(link.url), name);
      li.append(a);
      list.append(li);
    }
    block.hidden = links.length === 0;
  }

  // ---------------------------------------------------------- weather

  const WEATHER_TTL = 30 * 60 * 1000;
  // Minimal sky drawings (24 px grid, original), by kind.
  const SKY = {
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
    moon: '<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z"/>',
    cloud: '<path d="M7 18.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.2A3.4 3.4 0 0 0 7 18.5Z"/>',
    rain: '<path d="M7 15.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.2A3.4 3.4 0 0 0 7 15.5Z"/><path d="M9 18.5l-1 2.5M13 18.5l-1 2.5M17 18.5l-1 2.5"/>',
    snow: '<path d="M7 15.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.2A3.4 3.4 0 0 0 7 15.5Z"/><path d="M9 19.5h.01M12.5 21h.01M16 19.5h.01"/>',
    storm: '<path d="M7 15.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.2A3.4 3.4 0 0 0 7 15.5Z"/><path d="M12.5 16l-2 3.5h3l-2 3"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
  };
  // WMO weather codes (Open-Meteo) to a drawing and a word.
  function sky(code, day) {
    if (code === 0) return day ? ["sun", "Clear"] : ["moon", "Clear"];
    if (code <= 2) return day ? ["sun", "Partly cloudy"] : ["moon", "Partly cloudy"];
    if (code === 3) return ["cloud", "Cloudy"];
    if (code === 45 || code === 48) return ["fog", "Fog"];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      return ["snow", "Snow"];
    }
    if (code >= 95) return ["storm", "Thunderstorm"];
    return ["rain", "Rain"];
  }
  function fahrenheit() {
    const locales = hasServices ? Services.locale.regionalPrefsLocales ?? [] : [];
    return /-(US|LR|MM)$/i.test(locales[0] ?? "");
  }
  async function fetchWeather(city) {
    const geo = await fetch(
      "https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&name=" +
        encodeURIComponent(city),
      { credentials: "omit", referrerPolicy: "no-referrer" },
    ).then((r) => r.json());
    const place = geo?.results?.[0];
    if (!place) return null;
    const unit = fahrenheit() ? "fahrenheit" : "celsius";
    const now = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}` +
        `&longitude=${place.longitude}&current=temperature_2m,weather_code,is_day` +
        `&temperature_unit=${unit}`,
      { credentials: "omit", referrerPolicy: "no-referrer" },
    ).then((r) => r.json());
    const current = now?.current;
    if (!current) return null;
    return {
      city,
      at: Date.now(),
      name: place.name,
      temp: Math.round(current.temperature_2m),
      unit: unit === "fahrenheit" ? "°F" : "°C",
      code: current.weather_code,
      day: current.is_day === 1,
    };
  }
  async function drawWeather() {
    const box = $("weather");
    box.hidden = true;
    const city = pref.str("hune.newtab.weather.city").trim();
    if (!shows("hune.newtab.weather") || !city || !hasServices) return;
    let data = null;
    try {
      data = JSON.parse(pref.str("hune.newtab.weather.cache", "null"));
    } catch (_) { /* refetch */ }
    if (!data || data.city !== city || Date.now() - data.at > WEATHER_TTL) {
      try {
        data = await fetchWeather(city);
      } catch (e) {
        console.error("[HuneNewTab] weather", e);
        data = null;
      }
      if (data) {
        Services.prefs.setStringPref("hune.newtab.weather.cache", JSON.stringify(data));
      }
    }
    if (!data) return;
    const [kind, word] = sky(data.code, data.day);
    $("sky").innerHTML = SKY[kind];
    box.title = t(word);
    $("temp").textContent = `${data.temp}${data.unit}`;
    $("place").textContent = data.name;
    box.hidden = false;
  }

  // ---------------------------------------------------------- tasks

  // A short to-do list kept on this device, in a pref (JSON), so every new
  // tab shows the same list and it survives restarts. Done tasks sink to the
  // bottom; "Clear done" removes them.
  const TASKS_PREF = "hune.newtab.tasks.items";
  const MAX_TASKS = 50;

  function readTasks() {
    try {
      const list = JSON.parse(pref.str(TASKS_PREF, "[]"));
      if (!Array.isArray(list)) return [];
      return list
        .filter((x) => x && typeof x.text === "string" && x.text.trim())
        .map((x) => ({ id: String(x.id ?? ""), text: x.text.slice(0, 200), done: !!x.done }))
        .slice(0, MAX_TASKS);
    } catch (_) {
      return [];
    }
  }

  function writeTasks(list) {
    if (!hasServices) return;
    Services.prefs.setStringPref(TASKS_PREF, JSON.stringify(list.slice(0, MAX_TASKS)));
  }

  function drawTasks() {
    const chip = $("tasks-chip");
    chip.hidden = !shows("hune.newtab.tasks");
    if (chip.hidden) {
      if (!$("tasks-block").hidden) openDrawer(null);
      return;
    }
    const tasks = readTasks();
    const open = tasks.filter((x) => !x.done).length;
    const count = $("tasks-count");
    count.hidden = open === 0;
    count.textContent = String(open);
    chip.title = open ? `${t("Tasks")}: ${open}` : t("Tasks");
    chip.setAttribute("aria-label", chip.title);
    const list = $("tasks");
    // Keep the keyboard where it was across the redraw.
    const focused = list.contains(document.activeElement)
      ? document.activeElement
      : null;
    const focusId = focused?.closest("li")?.dataset.id;
    const focusClass = focused?.className;
    const focusIndex = focused
      ? [...list.children].indexOf(focused.closest("li"))
      : -1;
    list.replaceChildren();
    const ordered = [...tasks.filter((x) => !x.done), ...tasks.filter((x) => x.done)];
    for (const task of ordered) {
      const li = document.createElement("li");
      li.className = task.done ? "task done" : "task";
      const box = document.createElement("button");
      box.type = "button";
      box.className = "tick";
      box.setAttribute("role", "checkbox");
      box.setAttribute("aria-checked", String(task.done));
      box.setAttribute("aria-label", task.text);
      box.addEventListener("click", () => {
        writeTasks(readTasks().map((x) => x.id === task.id ? { ...x, done: !x.done } : x));
      });
      const text = document.createElement("span");
      text.className = "task-text";
      text.textContent = task.text;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "task-remove";
      remove.title = t("Remove");
      remove.setAttribute("aria-label", t("Remove"));
      remove.addEventListener("click", () => {
        writeTasks(readTasks().filter((x) => x.id !== task.id));
      });
      li.dataset.id = task.id;
      li.append(box, text, remove);
      list.append(li);
    }
    if (focused) {
      const same = [...list.children].find((li) => li.dataset.id === focusId);
      const li = same ?? list.children[Math.min(focusIndex, list.children.length - 1)];
      const target = li?.querySelector(`.${(same ? focusClass : "tick").split(" ")[0]}`);
      (target ?? $("task-input")).focus();
    }
    $("tasks-empty").hidden = tasks.length > 0;
    $("tasks-clear").hidden = !tasks.some((x) => x.done);
  }

  $("task-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const field = $("task-input");
    const text = field.value.trim();
    if (!text) return;
    const tasks = readTasks();
    if (tasks.length >= MAX_TASKS) return;
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    writeTasks([{ id, text, done: false }, ...tasks]);
    field.value = "";
  });
  $("tasks-clear").addEventListener("click", () => {
    writeTasks(readTasks().filter((x) => !x.done));
  });
  if (hasServices) {
    const tasksObserver = { observe: () => drawTasks() };
    Services.prefs.addObserver(TASKS_PREF, tasksObserver);
    addEventListener("unload", () => Services.prefs.removeObserver(TASKS_PREF, tasksObserver));
  }

  // ---------------------------------------------------------- what shows

  // ---------------------------------------------------------- drawers

  // The tasks drawer opens from the round button at the bottom left, and can
  // stay open from one new tab to the next.
  function openDrawer(id) {
    const open = id === "tasks-block";
    $("tasks-block").hidden = !open;
    $("tasks-chip").setAttribute("aria-expanded", String(open));
    if (hasServices) Services.prefs.setBoolPref("hune.newtab.tasks.open", open);
  }
  $("tasks-chip").addEventListener("click", () => {
    const opening = $("tasks-block").hidden;
    openDrawer(opening ? "tasks-block" : null);
    if (opening) $("task-input").focus();
  });
  document.addEventListener("mousedown", (e) => {
    const inside = e.target.closest?.(".drawer, .corner");
    if (!inside && !$("tasks-block").hidden) openDrawer(null);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("tasks-block").hidden) {
      openDrawer(null);
      $("tasks-chip").focus();
    }
  });

  // ---------------------------------------------------------- background

  const BG_PREF = "hune.newtab.background";
  const BG_FILE = "hune-newtab-background";
  // Bumped when a new picture is chosen, so every open new tab reloads it.
  const BG_VERSION_PREF = "hune.newtab.background.version";
  const KINDS = ["dunes", "colour", "gradient", "photos", "custom"];
  const wp = hasServices
    ? ChromeUtils.importESModule("resource://hune-modules/HuneWallpaper.sys.mjs")
    : null;
  let customUrl = null;
  let customInk = null;
  let photoUrl = null;
  // Which theme's text reads on a picture: the average colour of the zone
  // behind the clock and the search field, through the same contrast rule
  // as a free colour. Null when the picture cannot be sampled (the page
  // then keeps the theme of the system).
  async function inkOf(blob) {
    try {
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(32, 20);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(
        bitmap,
        bitmap.width * 0.2,
        0,
        bitmap.width * 0.6,
        bitmap.height * 0.7,
        0,
        0,
        32,
        20,
      );
      bitmap.close();
      const px = ctx.getImageData(0, 0, 32, 20).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < px.length; i += 4) {
        for (let c = 0; c < 3; c++) sum[c] += px[i + c];
      }
      const n = px.length / 4;
      const hex = "#" + sum.map((v) =>
        Math.round(v / n).toString(16).padStart(2, "0")
      ).join("");
      return wp.inkFor(hex);
    } catch (e) {
      console.error("[HuneNewTab] picture colour", e);
      return null;
    }
  }
  async function loadCustom() {
    if (customUrl || !hasServices) return customUrl;
    try {
      const bytes = await IOUtils.read(
        PathUtils.join(PathUtils.profileDir, BG_FILE),
      );
      const blob = new Blob([bytes], { type: "image/webp" });
      customInk = await inkOf(blob);
      customUrl = URL.createObjectURL(blob);
    } catch (_) {
      customUrl = null;
    }
    return customUrl;
  }
  // The photo of this session; null when the pack has none.
  async function loadPhoto() {
    if (!wp) return null;
    try {
      const current = await wp.currentPhoto();
      if (!current) return null;
      const blob = new Blob([current.bytes], { type: current.mime });
      // Revoked by applyBackground once another photo replaces it.
      return {
        url: URL.createObjectURL(blob),
        photo: current.photo,
        ink: await inkOf(blob),
      };
    } catch (e) {
      console.error("[HuneNewTab] photo", e);
      return null;
    }
  }
  function drawCredit(photo) {
    const credit = $("credit");
    credit.hidden = !photo;
    if (!photo) return;
    credit.href = photo.creditUrl;
    credit.textContent = t("Photo by %1$S, %2$S")
      .replace("%1$S", photo.photographer)
      .replace("%2$S", photo.source);
    credit.title = photo.license;
  }
  let drawing = 0;
  async function applyBackground() {
    const turn = ++drawing;
    let kind = pref.str(BG_PREF, "dunes");
    if (kind === "plain") kind = "colour";
    if (!KINDS.includes(kind)) kind = "dunes";
    let photo = null;
    let ink = null;
    let custom = null;
    if (kind === "custom") {
      custom = await loadCustom();
      if (custom) ink = customInk;
      else kind = "dunes";
    } else if (kind === "photos") {
      photo = await loadPhoto();
      if (photo) ink = photo.ink;
      else kind = "dunes";
    }
    // A newer call started meanwhile: it sets the background, not this one
    // (its blob may already have replaced and revoked this one's).
    if (turn !== drawing) {
      if (photo) URL.revokeObjectURL(photo.url);
      return;
    }
    if (custom) root.style.setProperty("--custom", `url("${custom}")`);
    if (photo) {
      root.style.setProperty("--photo", `url("${photo.url}")`);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = photo.url;
    }

    inkTheme = ink;
    if (kind === "colour" && wp) {
      const colour = wp.readColour(pref.str(`${BG_PREF}.colour`, "base"));
      root.style.setProperty(
        "--wallpaper-colour",
        colour.hex ?? `var(--wp-${colour.token})`,
      );
      inkTheme = colour.ink ?? null;
    }
    if (kind === "gradient" && wp) {
      root.setAttribute(
        "hune-gradient",
        wp.readGradient(pref.str(`${BG_PREF}.gradient`, "dusk")),
      );
    }
    drawCredit(photo?.photo ?? null);
    root.setAttribute("hune-background", kind);
    applyTheme();
  }
  $("credit").addEventListener("click", (e) => {
    const win = chromeWindow();
    if (!win?.openTrustedLinkIn) return;
    e.preventDefault();
    win.openTrustedLinkIn($("credit").href, "tab");
  });
  $("wallpaper-settings").addEventListener("click", () => {
    const win = chromeWindow();
    if (win?.switchToTabHavingURI) {
      win.switchToTabHavingURI("about:settings#wallpaper", true);
    } else {
      location.href = "about:settings#wallpaper";
    }
  });
  if (hasServices) {
    const bgObserver = {
      observe: (_s, _t, name) => {
        if (name === BG_VERSION_PREF && customUrl) {
          URL.revokeObjectURL(customUrl);
          customUrl = null;
        }
        applyBackground();
      },
    };
    const watched = [
      BG_PREF,
      `${BG_PREF}.colour`,
      `${BG_PREF}.gradient`,
      BG_VERSION_PREF,
      wp.PREFS.packUpdated,
    ];
    for (const n of watched) Services.prefs.addObserver(n, bgObserver);
    addEventListener("unload", () => {
      for (const n of watched) Services.prefs.removeObserver(n, bgObserver);
    });
    // The pack is checked at most once a week, and only with an address set.
    wp.maybeRefreshPack();
  }
  // The buttons and fields ease between colours once the page has settled in
  // its theme, never as it opens (#372): a wallpaper can turn it (its ink).
  applyBackground().finally(() =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => root.setAttribute("hune-settled", ""))
    )
  );

  // ---------------------------------------------------------- what shows

  function drawAll() {
    $("clock-block").hidden = !shows("hune.newtab.clock");
    drawTasks();
    drawFrequent().catch((e) => {
      console.error("[HuneNewTab] frequent", e);
      $("frequent-block").hidden = true;
    });
    drawWeather();
  }

  const tune = $("tune");
  const panel = $("tune-panel");
  const cityRow = $("city-row");
  const city = $("city");
  function setOpen(open) {
    panel.hidden = !open;
    tune.setAttribute("aria-expanded", String(open));
  }
  tune.addEventListener("click", () => setOpen(panel.hidden));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) {
      setOpen(false);
      tune.focus();
    }
  });
  document.addEventListener("mousedown", (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !tune.contains(e.target)) {
      setOpen(false);
    }
  });
  for (const box of panel.querySelectorAll("input[data-pref]")) {
    const name = box.dataset.pref;
    box.checked = shows(name);
    box.addEventListener("change", () => {
      if (hasServices) Services.prefs.setBoolPref(name, box.checked);
      if (name === "hune.newtab.weather") {
        cityRow.hidden = !box.checked;
        if (box.checked) city.focus();
      }
      drawAll();
    });
  }
  // Settings > Appearance > New tab changes the same prefs: an open new tab
  // follows at once.
  if (hasServices) {
    const showObserver = {
      observe: (_s, _t, name) => {
        const box = panel.querySelector(`input[data-pref="${name}"]`);
        if (box) box.checked = shows(name);
        drawAll();
      },
    };
    const names = Object.keys(SHOW);
    for (const n of names) Services.prefs.addObserver(n, showObserver);
    addEventListener("unload", () => {
      for (const n of names) Services.prefs.removeObserver(n, showObserver);
    });
  }
  cityRow.hidden = !shows("hune.newtab.weather");
  city.value = pref.str("hune.newtab.weather.city");
  city.addEventListener("change", () => {
    if (hasServices) {
      Services.prefs.setStringPref("hune.newtab.weather.city", city.value.trim());
    }
    drawWeather();
  });

  drawAll();
  if (shows("hune.newtab.tasks") && pref.bool("hune.newtab.tasks.open", false)) {
    openDrawer("tasks-block");
  }
})();
