// SPDX-License-Identifier: MPL-2.0
//
// The chrome scripts of hune/qa-upgrade.ts: what the previous release is
// made to hold (BUILD_*), and what a window, the profile and the pages hold
// afterwards (READ_*). Every value is invented here. Each script returns
// plain JSON and stays inside Marionette's 30 s.

const WAIT = `const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 15000) => {
    for (let t = 0; t < ms; t += 200) { const v = await fn(); if (v) return v; await wait(200); }
    return await fn();
  };
  const open = async (url, opts = {}) => {
    const t = gBrowser.addTrustedTab(url, opts);
    gBrowser.selectedTab = t;
    await until(() => t.linkedBrowser.currentURI.spec === url && !t.hasAttribute("busy"));
    await wait(300);
    return t;
  };
  const byUrl = (end) => gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.spec.endsWith(end));`;

const CONTAINERS =
  `const { ContextualIdentityService } = ChromeUtils.importESModule("moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs");`;

const SEARCH =
  `const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");`;

/** [name, own cookies]: a space from the "+" card, as a user makes one. */
export const BUILD_SPACE = `
  const [name, own, icon, color, gradient] = arguments;
  return (async () => {
    ${WAIT}
    const before = window.workspacesFuncs.getSelectedWorkspaceID();
    document.querySelector("#hune-spaces .hune-spaces-add").click();
    const card = await until(() => document.querySelector("#hune-space-card:not(.closing) .hsc-card"));
    if (!card) return { error: "no space card" };
    const field = card.querySelector(".hsc-name");
    field.value = name;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    card.querySelector('.hsc-icon[data-key="' + icon + '"]').click();
    card.querySelector('.hsc-color[data-key="' + color + '"]').click();
    if (gradient) card.querySelector('.hsc-seg [data-key="gradient"]').click();
    const box = card.querySelector(".hsc-own input");
    if (box.checked !== own) box.click();
    card.querySelector(".hsc-ok").click();
    await until(() => window.workspacesFuncs.getSelectedWorkspaceID() !== before);
    await wait(1200);
    return { id: window.workspacesFuncs.getSelectedWorkspaceID(), before };
  })();`;

/** Goes to the space of that name with its dot. */
export const GO_SPACE = `
  const [name] = arguments;
  return (async () => {
    ${WAIT}
    const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
    const i = store.order.findIndex((id) => new Map(store.data).get(id)?.name === name);
    document.querySelectorAll("#hune-spaces .hune-spaces-dot")[i]?.click();
    const ok = await until(() => window.workspacesFuncs.getSelectedWorkspaceID() === store.order[i]);
    await wait(800);
    return { i, ok };
  })();`;

/** Opens pages in the current space, each loaded, the last one in front. */
export const BUILD_TABS = `
  const [urls, uc] = arguments;
  return (async () => {
    ${WAIT}
    for (const u of urls) await open(u, uc ? { userContextId: uc } : {});
    return gBrowser.tabs.length;
  })();`;

/** Pins, folders (one folded, one "Never sleep"), a split, sleep, marks. */
export const BUILD_ARRANGE = `
  return (async () => {
    ${WAIT}
    const out = {};
    for (const end of ["/pin-mail", "/pin-music"]) gBrowser.pinTab(byUrl(end));
    const folder = (label, ends) => gBrowser.addTabGroup(ends.map(byUrl), { label, color: "purple", insertBefore: byUrl(ends[0]) });
    const recipes = folder("Recipes", ["/bread", "/soup"]);
    const trips = folder("Trips", ["/lisbon", "/oslo", "/kyoto"]);
    await wait(500);
    Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({
      ...JSON.parse(Services.prefs.getStringPref("hune.tabs.folders", "{}")),
      [recipes.id]: { color: "#b45aa0", icon: "coffee" },
      [trips.id]: { color: "#5e7387", icon: "plane" } }));
    Services.prefs.setStringPref("hune.tabs.awakeFolders", JSON.stringify([recipes.id]));
    trips.collapsed = true;
    const awake = byUrl("/radio");
    awake.setAttribute("hune-never-sleep", "true");
    SessionStore.setCustomTabValue(awake, "hune-never-sleep", "true");
    gBrowser.selectedTab = byUrl("/left");
    await wait(300);
    out.split = !!gBrowser.addTabSplitView([byUrl("/left"), byUrl("/right")]);
    await wait(1500);
    gBrowser.selectedTab = byUrl("/front");
    await wait(500);
    out.slept = [];
    for (const end of ["/asleep-1", "/asleep-2"]) {
      const t = byUrl(end);
      await gBrowser.prepareDiscardBrowser?.(t);
      gBrowser.discardBrowser(t, true);
      out.slept.push(t.hasAttribute("pending"));
    }
    return out;
  })();`;

/** A second window, on the space it opens in, with its own pages. */
export const BUILD_WINDOW = `
  const [urls] = arguments;
  return (async () => {
    ${WAIT}
    const w = OpenBrowserWindow();
    await until(() => w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise);
    await w.delayedStartupPromise;
    await wait(3000);
    for (const u of urls) {
      const t = w.gBrowser.addTrustedTab(u);
      w.gBrowser.selectedTab = t;
      await until(() => t.linkedBrowser.currentURI.spec === u && !t.hasAttribute("busy"));
    }
    const blank = w.gBrowser.tabs.filter((t) => !t.linkedBrowser.currentURI.spec.startsWith("http"));
    for (const t of blank) if (!t.hidden) w.gBrowser.removeTab(t, { animate: false });
    await wait(500);
    window.focus();
    return w.gBrowser.tabs.length;
  })();`;

/** Bookmarks, history, cookies, permissions, zoom, searches, downloads. */
export const BUILD_DATA = `
  const [base, dir, jars, primary] = arguments;
  return (async () => {
    ${WAIT}
    const out = {};
    const B = PlacesUtils.bookmarks;
    await B.insertTree({ guid: B.toolbarGuid, children: [
      { title: "Bar page", url: base + "/bar-page" },
      { title: "Bar folder", type: B.TYPE_FOLDER, children: [
        { title: "Inside the bar folder", url: base + "/bar-inside" } ] } ] });
    await B.insertTree({ guid: B.menuGuid, children: [
      { title: "Reading", type: B.TYPE_FOLDER, children: [
        { title: "Long read", url: base + "/long-read" },
        { title: "Deeper", type: B.TYPE_FOLDER, children: [ { title: "Été à Kyoto", url: base + "/ete" } ] } ] } ] });
    await B.insert({ parentGuid: B.unfiledGuid, title: "Other page", url: base + "/other-page" });
    PlacesUtils.tagging.tagURI(Services.io.newURI(base + "/long-read"), ["later", "essay"]);
    await PlacesUtils.keywords.insert({ keyword: "lr", url: base + "/long-read" });
    const day = 864e5, now = Date.now();
    await PlacesUtils.history.insertMany(Array.from({ length: 40 }, (_, i) => ({
      url: base + "/history/" + i, title: "Visited " + i,
      visits: Array.from({ length: 1 + (i % 3) }, (_, k) => ({ date: new Date(now - i * day - k * 60000), transition: 1 })) })));
    out.cookies = 0;
    for (const [uc, tag] of [[0, "shared"], ...jars.map((uc) => [uc, "jar" + uc])]) {
      const oa = { userContextId: uc };
      const add = (host, name, session) => {
        Services.cookies.add(host, "/", name, tag + "-value", true, true, session,
          now + 90 * day, oa, Ci.nsICookie.SAMESITE_LAX, Ci.nsICookie.SCHEME_HTTPS);
        out.cookies++;
      };
      add("accounts.example.test", "sid", false);
      add(".example.test", "prefs", false);
      add("shop.example.test", "basket", true);
    }
    const ssm = Services.scriptSecurityManager;
    const site = (url, oa = {}) => ssm.createContentPrincipal(Services.io.newURI(url), oa);
    Services.perms.addFromPrincipal(site("https://maps.example.test"), "geo", Services.perms.ALLOW_ACTION);
    Services.perms.addFromPrincipal(site("https://call.example.test"), "camera", Services.perms.ALLOW_ACTION);
    Services.perms.addFromPrincipal(site("https://call.example.test"), "microphone", Services.perms.ALLOW_ACTION);
    Services.perms.addFromPrincipal(site("https://news.example.test"), "desktop-notification", Services.perms.DENY_ACTION);
    Services.perms.addFromPrincipal(site("https://bank.example.test"), "popup", Services.perms.ALLOW_ACTION);
    if (jars[0]) Services.perms.addFromPrincipal(site("https://maps.example.test", { userContextId: jars[0] }), "geo", Services.perms.DENY_ACTION);
    Services.perms.addFromPrincipal(site("https://broken.example.test"), "trackingAllowList", Services.perms.ALLOW_ACTION);
    const cps = Cc["@mozilla.org/content-pref/service;1"].getService(Ci.nsIContentPrefService2);
    await new Promise((ok) => cps.set("zoom.example.test", "browser.content.full-zoom", 1.5, null, { handleCompletion: ok, handleError() {}, handleResult() {} }));
    const { FormHistory } = ChromeUtils.importESModule("resource://gre/modules/FormHistory.sys.mjs");
    await FormHistory.update({ op: "add", fieldname: "searchbar-history", value: "sand dunes" });
    await FormHistory.update({ op: "add", fieldname: "city", value: "Le Havre" });
    // Sign-ins: made up, with accents, a site password and an HTTP one.
    const login = (origin, realm, user, pass) => {
      const l = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
      l.init(origin, realm ? null : origin, realm, user, pass, realm ? "" : "user", realm ? "" : "pass");
      return l;
    };
    await Services.logins.initializationPromise;
    await Services.logins.addLogins([
      login("https://accounts.example.test", null, "nadia@example.test", "Sable-et-Vent 1"),
      login("https://accounts.example.test", null, "work@example.test", "Dune#Été€2"),
      login("https://shop.example.test", null, "nadia", "p&\\"'<>=3"),
      login("https://router.example.test", "Router", "admin", "Phare-4") ]);
    Services.logins.setLoginSavingEnabled("https://never.example.test", false);
    if (primary) {
      // As Firefox's own dialog does (changemp.js).
      const { ProfileKekPassword } = ChromeUtils.importESModule("resource://gre/modules/ProfileKekPassword.sys.mjs");
      const token = Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(Ci.nsIPKCS11Token);
      await ProfileKekPassword.update("", primary);
      await token.changePassword("", primary);
      out.primary = token.hasPassword;
    }
    // A finished download and a paused one.
    const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
    const { DownloadHistory } = ChromeUtils.importESModule("resource://gre/modules/DownloadHistory.sys.mjs");
    const list = await Downloads.getList(Downloads.PUBLIC);
    const done = await Downloads.createDownload({ source: base + "/file/report.txt", target: PathUtils.join(dir, "report.txt") });
    await list.add(done);
    await DownloadHistory.addDownloadToHistory(done);
    await done.start();
    const half = await Downloads.createDownload({ source: base + "/file/slow.bin", target: { path: PathUtils.join(dir, "slow.bin"), partFilePath: PathUtils.join(dir, "slow.bin.part") } });
    half.tryToKeepPartialData = true;
    await list.add(half);
    half.start().catch(() => {});
    await until(() => half.currentBytes > 0);
    await half.cancel();
    out.downloads = { done: done.succeeded, half: half.hasPartialData };
    return out;
  })();`;

/** Everything a user can change in the settings, at a value that is not the default. */
export const SETTINGS: Record<string, string | number | boolean> = {
  "hune.theme.mode": "night",
  "hune.theme.sitesFollow": false,
  "hune.theme.tint": "#b45aa0",
  "hune.ui.animationMs": 160,
  "browser.toolbars.bookmarks.visibility": "always",
  "hune.update.enabled": false,
  // The default browser reminder shows on the third launch, which is this
  // build's first here: answered before, it must not come back.
  "hune.defaultReminder.done": true,
  "hune.glance.modifier": "ctrl-alt",
  "hune.tabs.undoClose": true,
  "hune.tabs.folderSleepDelay": 1200,
  "hune.tabs.autoUnload":
    '{"enabled":true,"minInactiveMinutes":90,"excludePatterns":["radio.example.test"]}',
  "hune.tabs.foldEarlier": true,
  "hune.spaces.icons": true,
  "hune.sidebar.showNewTab": false,
  "hune.cookies.hideBanners": false,
  "hune.newtab.clock": false,
  "hune.newtab.tasks.items":
    '[{"text":"Water the plants","done":false},{"text":"Call the shop","done":true}]',
  "hune.newtab.background": "colour",
  "hune.newtab.background.colour": "sage",
  "hune.newtab.weather.city": "Le Havre",
  "hune.shortcuts": '{"palette":""}',
  "hune.launcher.enabled": false,
  "browser.search.suggest.enabled": true,
  "browser.download.useDownloadDir": false,
  "privacy.globalprivacycontrol.enabled": false,
  "dom.security.https_only_mode": false,
  // Secure DNS by an address that does not exist: names go on resolving.
  "network.trr.mode": 2,
  "network.trr.uri": "https://dns.example.test/dns-query",
  "browser.ctrlTab.sortByRecentlyUsed": false,
  "accessibility.typeaheadfind": true,
};

/** Sets SETTINGS, the hidden menu entries, the search engine, a mod. */
export const BUILD_SETTINGS = `
  const [settings, menuShow, menuHide] = arguments;
  return (async () => {
    ${WAIT}
    for (const [name, v] of Object.entries(settings)) {
      if (typeof v === "boolean") Services.prefs.setBoolPref(name, v);
      else if (typeof v === "number") Services.prefs.setIntPref(name, v);
      else Services.prefs.setStringPref(name, v);
    }
    const hidden = Services.prefs.getStringPref("hune.menus.hidden", "").split(",").filter((x) => x && x !== menuShow);
    Services.prefs.setStringPref("hune.menus.hidden", [...hidden, menuHide].join(","));
    ${SEARCH}
    await SearchService.addUserEngine({ name: "Invented search", url: "https://search.example.test/?q={searchTerms}", alias: "@inv" });
    const engines = await SearchService.getVisibleEngines();
    const other = engines.find((e) => e.name === "Qwant");
    if (other) await SearchService.setDefault(other, SearchService.CHANGE_REASON.USER);
    const css = PathUtils.join(PathUtils.profileDir, "chrome", "CSS");
    await IOUtils.makeDirectory(css, { ignoreExisting: true });
    await IOUtils.writeUTF8(PathUtils.join(css, "upgrade-mod.css"), ":root { --hune-upgrade-mod: 1; }\\n");
    await IOUtils.writeUTF8(PathUtils.join(css, "upgrade-mod-off.css"), ":root { --hune-upgrade-mod-off: 1; }\\n");
    window.dispatchEvent(new CustomEvent("hune-mods", { detail: JSON.stringify({ action: "rebuild" }) }));
    await wait(1000);
    window.dispatchEvent(new CustomEvent("hune-mods", { detail: JSON.stringify({ action: "set", name: "upgrade-mod-off.css", enabled: false }) }));
    await wait(1000);
    return { engine: (await SearchService.getDefault()).name };
  })();`;

/** Compact mode, icons only, the address field's place, as the layout menu sets them. */
export const BUILD_LAYOUT = `
  const [want] = arguments;
  return (async () => {
    ${WAIT}
    if (want.compact) {
      Services.prefs.setStringPref("hune.compact.mode", want.compact);
      Services.prefs.setBoolPref("hune.compact.enabled", true);
    }
    if (want.float) Services.prefs.setStringPref("hune.compact.sidebarMode", "float");
    if (want.urlbar) Services.prefs.setStringPref("hune.urlbar.position", want.urlbar);
    if (want.topbar) Services.prefs.setStringPref("hune.topbar.mode", want.topbar);
    if (want.right) Services.prefs.setBoolPref("sidebar.position_start", false);
    if (want.icons) await SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: false });
    await wait(1500);
    return true;
  })();`;

/** Installs the .xpi for good, puts its button in the top bar. */
export const BUILD_EXTENSION = `
  const [file, id, widget] = arguments;
  return (async () => {
    ${WAIT}
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
    const install = await AddonManager.getInstallForFile(new FileUtils.File(file));
    const addon = await install.install();
    await until(() => WebExtensionPolicy.getByID(id)?.active);
    await wait(1500);
    CustomizableUI.addWidgetToArea(widget, "nav-bar");
    // A button of the user's own choice in the top bar.
    CustomizableUI.addWidgetToArea("print-button", "nav-bar");
    return { active: addon.isActive, temporary: addon.temporarilyInstalled, area: CustomizableUI.getPlacementOfWidget(widget)?.area ?? null };
  })();`;

/** "Allow in private windows" clicked in the extension's row of hune://extensions. */
export const ALLOW_PRIVATE = `
  const [name] = arguments;
  return (async () => {
    ${WAIT}
    const tab = gBrowser.addTrustedTab("about:hune-extensions");
    gBrowser.selectedTab = tab;
    const row = await until(() => [...(tab.linkedBrowser.contentDocument?.querySelectorAll("#extensions .ext") ?? [])]
      .find((r) => r.querySelector(".t")?.firstChild?.textContent === name));
    if (!row) return { error: "no row" };
    const fold = row.querySelector("[aria-expanded]");
    if (fold.getAttribute("aria-expanded") !== "true") fold.click();
    const page = tab.linkedBrowser.contentDocument;
    const find = () => page.querySelector('#extensions .opts [role=switch][aria-label="Allow in private windows"]');
    const sw = await until(find);
    if (!sw) return { error: "no switch" };
    const before = sw.getAttribute("aria-checked");
    if (before !== "true") sw.click();
    await wait(2500);
    const after = find()?.getAttribute("aria-checked") ?? null;
    gBrowser.removeTab(tab, { animate: false });
    return { before, after };
  })();`;

/** The site's page: local storage and IndexedDB, written with ?set=, said in its title. */
export const STORE_PAGE =
  `<!doctype html><title>...</title><script>(async () => {
  const value = new URLSearchParams(location.search).get("set");
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open("hune-upgrade", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("s");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  const tx = (mode, fn) => new Promise((ok, no) => {
    const r = fn(db.transaction("s", mode).objectStore("s"));
    r.onsuccess = () => ok(r.result ?? null);
    r.onerror = () => no(r.error);
  });
  if (value) {
    localStorage.setItem("draft", value);
    document.cookie = "page=" + encodeURIComponent(value) + "; max-age=864000";
    await tx("readwrite", (s) => s.put(value, "draft"));
  }
  document.title = "store: " + [localStorage.getItem("draft"), await tx("readonly", (s) => s.get("draft")), decodeURIComponent(document.cookie)].join(" | ");
})();</script>`;

/** Opens that page in a cookie jar, reads its title, closes it. */
export const READ_STORE = `
  const [url, uc] = arguments;
  return (async () => {
    ${WAIT}
    const front = gBrowser.selectedTab;
    const t = gBrowser.addTrustedTab(url, uc ? { userContextId: uc } : {});
    gBrowser.selectedTab = t;
    await until(() => t.linkedBrowser.contentTitle?.startsWith("store: "));
    const title = t.linkedBrowser.contentTitle;
    gBrowser.selectedTab = front;
    gBrowser.removeTab(t, { animate: false });
    return title;
  })();`;

/** Every open normal window: its space, tabs, folders, splits and layout. */
export const READ_WINDOWS = `
  const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
  const names = new Map(store.data || []);
  const looks = JSON.parse(Services.prefs.getStringPref("hune.tabs.folders", "{}"));
  const space = (id) => names.get(id)?.name ?? null;
  const state = (t) => { try { return JSON.parse(SessionStore.getTabState(t)); } catch { return {}; } };
  return [...Services.wm.getEnumerator("navigator:browser")].filter((w) => !w.closed && !PrivateBrowsingUtils.isWindowPrivate(w)).map((w) => {
    const doc = w.document, root = doc.documentElement;
    const shown = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && w.getComputedStyle(e).visibility !== "collapse"; };
    const strip = doc.getElementById("tabbrowser-tabs");
    return {
      space: space(w.workspacesFuncs?.getSelectedWorkspaceID()),
      tabs: w.gBrowser.tabs.map((t) => {
        const s = state(t), e = s.entries?.[(s.index || s.entries.length) - 1];
        return { url: e?.url ?? t.linkedBrowser.currentURI.spec, title: t.label, space: space(t.getAttribute("floorpWorkspaceId")),
          uc: t.userContextId ?? 0, pinned: t.pinned, hidden: !!t.hidden, asleep: t.hasAttribute("pending"), front: t.selected,
          neverSleep: t.hasAttribute("hune-never-sleep"), folder: t.group?.label ?? null,
          split: t.splitview ? w.gBrowser.tabs.filter((x) => x.splitview === t.splitview).map((x) => x.label) : null };
      }),
      folders: w.gBrowser.getAllTabGroups().map((g) => ({ label: g.label, collapsed: g.collapsed, tabs: g.tabs.map((t) => t.label),
        look: looks[g.id] ?? null, neverSleep: g.hasAttribute("hune-never-sleep") })),
      layout: {
        theme: root.getAttribute("hune-theme"),
        iconsOnly: strip.getAttribute("orient") === "vertical" && !strip.hasAttribute("expanded"),
        compact: Object.fromEntries([...root.attributes].filter((a) => /^hune-(compact|topbar-mode|urlbar-position)/.test(a.name)).map((a) => [a.name, a.value])),
        urlbarInSidebar: !!doc.getElementById("urlbar-container")?.closest("#sidebar-container, #sidebar-main, #hune-sidebar-head"),
        sidebarSide: strip.getBoundingClientRect().left > w.innerWidth / 2 ? "right" : "left",
        bookmarksBar: shown(doc.getElementById("PersonalToolbar")),
        dots: doc.querySelectorAll("#hune-spaces .hune-spaces-dot").length,
        navBar: w.CustomizableUI.getWidgetIdsInArea("nav-bar"),
      },
    };
  });`;

/** What the profile holds: everything but the windows. Never prints a real value: all is invented. */
export const READ_PROFILE = `
  const [password, extension, widget, names] = arguments;
  return (async () => {
    ${WAIT}
    ${CONTAINERS}
    const out = {};
    const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
    const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
    const data = new Map(store.data || []);
    out.spaces = (store.order || []).map((id) => ({ id, ...data.get(id), look: looks[id] ?? null }));
    out.containers = ContextualIdentityService.getPublicIdentities().map((i) => ({ uc: i.userContextId, name: i.name ?? i.l10nId, color: i.color, icon: i.icon }));
    const flat = (n, at) => [
      ...(n.type === "text/x-moz-place" ? [{ at, title: n.title, url: n.uri, tags: n.tags ?? "", keyword: n.keyword ?? "" }] : []),
      ...(n.children ?? []).flatMap((c) => flat(c, at + "/" + (n.title || n.root || ""))) ];
    out.bookmarks = flat(await PlacesUtils.promiseBookmarksTree("root________"), "");
    const db = await PlacesUtils.promiseDBConnection();
    out.history = Object.fromEntries((await db.execute("SELECT url, title, visit_count FROM moz_places WHERE visit_count > 0"))
      .filter((r) => /^http.*(?<!\\/store)$/.test(r.getResultByName("url").split("?")[0]))
      .map((r) => [r.getResultByName("url"), r.getResultByName("title") + " x" + r.getResultByName("visit_count")]));
    out.cookies = Object.fromEntries(Services.cookies.cookies.map((c) => [c.host + " " + c.name + " jar" + c.originAttributes.userContextId, c.value]));
    out.permissions = Object.fromEntries(Services.perms.all.filter((p) => /\\.example\\.test$/.test(p.principal.host ?? "")).map((p) => [p.principal.origin + " " + p.type, p.capability]));
    const cps = Cc["@mozilla.org/content-pref/service;1"].getService(Ci.nsIContentPrefService2);
    out.zoom = await new Promise((ok) => { let v = null; cps.getByDomainAndName("zoom.example.test", "browser.content.full-zoom", null, { handleResult: (p) => { v = p.value; }, handleError() {}, handleCompletion: () => ok(v) }); });
    const { FormHistory } = ChromeUtils.importESModule("resource://gre/modules/FormHistory.sys.mjs");
    out.forms = (await FormHistory.search(["fieldname", "value"], {})).map((f) => f.fieldname + "=" + f.value).sort();
    await Services.logins.initializationPromise;
    // Changing the password to itself tells whether it is the right one, and
    // opens the store, without the prompt.
    const token = Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(Ci.nsIPKCS11Token);
    out.primary = { set: token.hasPassword };
    if (token.hasPassword) {
      const opens = (p) => token.changePassword(p, p).then(() => true, () => false);
      Object.assign(out.primary, { locked: !token.isLoggedIn, wrong: await opens("not it"), right: await opens(password), open: token.isLoggedIn });
    }
    out.logins = (await Services.logins.getAllLogins()).map((l) => [l.origin, l.httpRealm ?? "", l.username, l.password].join(" | ")).sort();
    out.neverSave = await Services.logins.getAllDisabledHosts();
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
    await until(() => WebExtensionPolicy.getByID(extension)?.active, 10000);
    out.extensions = (await AddonManager.getAddonsByTypes(["extension"])).filter((a) => !a.isBuiltin && !a.isSystem)
      .map((a) => ({ id: a.id, version: a.version, active: a.isActive, installed: !a.temporarilyInstalled })).sort((a, b) => a.id < b.id ? -1 : 1);
    out.extension = { granted: (await ExtensionPermissions.get(extension)).permissions.includes("internal:privateBrowsingAllowed"),
      area: CustomizableUI.getPlacementOfWidget(widget)?.area ?? null,
      // Its background page shows on the button what storage.local held.
      kept: await until(() => /note: [\\w-]+/.exec(document.getElementById(widget)?.outerHTML ?? "")?.[0], 8000) ?? null };
    const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
    const { DownloadHistory } = ChromeUtils.importESModule("resource://gre/modules/DownloadHistory.sys.mjs");
    const name = (d) => PathUtils.filename(d.target.path);
    out.downloads = (await (await DownloadHistory.getList({ type: Downloads.PUBLIC })).getAll()).map((d) => name(d) + " " + (d.succeeded ? "done" : d.hasPartialData ? "paused at " + (d.currentBytes > 0) : "stopped")).sort();
    ${SEARCH}
    await SearchService.init();
    out.search = { engine: (await SearchService.getDefault()).name, engines: (await SearchService.getVisibleEngines()).map((e) => e.name) };
    const css = getComputedStyle(document.documentElement);
    out.mods = { on: css.getPropertyValue("--hune-upgrade-mod").trim(), off: css.getPropertyValue("--hune-upgrade-mod-off").trim() };
    out.wallpaper = await IOUtils.exists(PathUtils.join(PathUtils.profileDir, "hune-newtab-background"));
    out.closedTabs = SessionStore.getClosedTabCount();
    const value = (b, n) => { const t = b.getPrefType(n); return t === b.PREF_BOOL ? b.getBoolPref(n) : t === b.PREF_INT ? b.getIntPref(n) : t === b.PREF_STRING ? b.getStringPref(n) : null; };
    out.userPrefs = Object.fromEntries(Services.prefs.getChildList("").filter((n) => Services.prefs.prefHasUserValue(n)).sort().map((n) => [n, value(Services.prefs, n)]));
    out.hunePrefs = Object.fromEntries(Services.prefs.getChildList("hune.").sort().map((n) => [n, value(Services.prefs, n)]));
    // The value in force of settings read before: a user's value equal to a
    // new default is no longer written, and nothing is lost.
    out.inForce = Object.fromEntries((names ?? []).map((n) => [n, value(Services.prefs, n)]).filter(([, v]) => v !== null));
    return out;
  })();`;

/** Whether the extension is shown in a new private window, then closes it. */
export const READ_PRIVATE = `
  const [id, widget] = arguments;
  return (async () => {
    ${WAIT}
    const w = OpenBrowserWindow({ private: true });
    await until(() => w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise);
    await w.delayedStartupPromise;
    await wait(2000);
    const e = w.document.getElementById(widget), r = e?.getBoundingClientRect();
    const out = { runs: WebExtensionPolicy.getByID(id)?.privateBrowsingAllowed ?? null, button: !!r && r.width > 0 && r.height > 0 };
    w.close();
    await wait(1000);
    return out;
  })();`;

/** What shows at the start that the user did not open. */
export const READ_SURPRISES = `
  return {
    pages: [...Services.wm.getEnumerator("navigator:browser")].flatMap((w) => w.gBrowser.tabs.map((t) => t.linkedBrowser.currentURI.spec)).filter((u) => !u.startsWith("http")),
    cards: [...document.querySelectorAll("#hune-update-card, #hune-default-reminder, [id^=hune-][role=dialog], [id^=hune-][role=alertdialog]")]
      .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.id),
    bars: gNotificationBox.allNotifications.map((n) => n.getAttribute("value")),
    dialogs: gDialogBox?.isOpen ? ["a dialog"] : [],
  };`;
