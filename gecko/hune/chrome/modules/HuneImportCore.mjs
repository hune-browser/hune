// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// The parts of the importer (pages/import.js) that need no browser API, so
// they are tested on the host (hune/import_test.ts): the history in chunks,
// the extensions of a Firefox-family or Chromium profile, and the passwords
// step that never opens a file picker on its own. Everything read here is
// secret-adjacent: nothing is logged.

export const HISTORY_DAYS_DEFAULT = 90;
export const HISTORY_PAGE_ROWS = 4000;
export const MAX_VISITS_PER_PAGE = 20;
const INSERT_BATCH = 500;

/** Microseconds (the unit of Places) of the oldest visit to import; 0 for all. */
export function historySince(days, now = Date.now()) {
  if (days === null || days === undefined || days === Infinity) return 0;
  return (now - days * 864e5) * 1000;
}

const VALID_URL = /^(https?|ftp):/i;

/** The roots of a Firefox-family profile whose bookmarks are imported. */
export const GECKO_BOOKMARK_ROOTS = ["toolbar_____", "menu________", "unfiled_____"];

/**
 * The pages of Firefox's default bookmarks (its default-bookmarks.html, in
 * every language and the older sets): "Get Help", "Customize Firefox",
 * "Get Involved", "About Us", "Getting Started". Paths after an optional
 * language ("/fr/", "/en-US/"); a query of utm_ fields only.
 */
const FIREFOX_DEFAULT_PAGE =
  /^https?:\/\/(?:www\.|support\.)?mozilla\.(?:org|com)\/(?:[a-z]{2,3}(?:-[A-Za-z]{2,4})?\/)?(?:products\/firefox|kb\/customize-firefox-controls-buttons-and-toolbars|contribute|about|firefox\/(?:central|help|customize|features|about))\/?(?:\?(?:utm_[a-z]+=[^&#]*&?)+)?$/;

/**
 * True for a bookmark of Firefox's default set that the user never touched
 * (RC17, shot 81: every Firefox profile imported brought its "Mozilla
 * Firefox" folder, in each of its languages). Places writes lastModified =
 * dateAdded when it makes the set; a rename, a move or a new address
 * changes lastModified, and then the bookmark is the user's. Without a
 * lastModified (an old or hand-made profile) nothing is skipped.
 */
export function isUntouchedFirefoxDefault(node) {
  return node.type === 1 && typeof node.url === "string" &&
    FIREFOX_DEFAULT_PAGE.test(node.url) &&
    typeof node.modified === "number" && node.modified === node.added;
}

/** The title of Firefox's default folder, the same in every language. */
export const FIREFOX_DEFAULT_FOLDER = "Mozilla Firefox";

/**
 * The titles Firefox gives its default bookmarks (default-bookmarks.ftl of
 * Firefox 161's language packs, and the older English set), any language.
 */
export const FIREFOX_DEFAULT_TITLES = new Set([
  // en-US, en-GB, the older sets
  "Get Help", "Customize Firefox", "Customise Firefox", "Get Involved",
  "About Us", "Getting Started", "Help and Tutorials",
  // ar
  "احصل على مُساعدة", "خصّص Firefox", "كيفية المساهمة", "معلومات عنا",
  // cs
  "Získat pomoc", "Přizpůsobení Firefoxu", "Zapojte se", "O nás",
  // da
  "Få hjælp", "Tilpas Firefox", "Bliv involveret", "Om os",
  // de
  "Hilfe erhalten", "Firefox anpassen", "Mitmachen", "Über uns",
  // el
  "Λήψη βοήθειας", "Προσαρμογή του Firefox", "Συμμετοχή", "Σχετικά με εμάς",
  // es-AR, es-ES, es-MX
  "Obtené ayuda", "Personalizá Firefox", "Participa", "Sobre nosotros",
  "Obtener ayuda", "Personalice Firefox", "Involúcrese", "Acerca de nosotros",
  "Personalizar Firefox", "Involúcrate",
  // fi
  "Etsi ohjeita", "Mukauta Firefoxia", "Tule mukaan", "Tietoja meistä",
  // fr
  "Obtenir de l’aide", "Obtenir de l'aide", "Personnaliser Firefox",
  "Participer", "À propos de Mozilla",
  // hu
  "Segítség kérése", "Firefox testreszabása", "Csatlakozzon", "Rólunk",
  // id
  "Dapatkan Bantuan", "Ubahsuai Firefox", "Mari Berperan", "Tentang Kami",
  // it
  "Ricevi assistenza", "Personalizza Firefox", "Collabora con noi",
  "Informazioni",
  // ja
  "Mozilla サポート", "Firefox をカスタマイズ", "コミュニティに参加",
  "Mozilla について",
  // ko
  "도움 받기", "Firefox 사용자 지정", "참여하기", "회사 소개",
  // nb-NO
  "Få hjelp", "Tilpass Firefox", "Engasjer deg", "Om oss",
  // nl
  "Hulp verkrijgen", "Firefox aanpassen", "Meewerken", "Over ons",
  // pl
  "Pomoc", "Dostosuj Firefoksa", "Dołącz do nas", "O nas",
  // pt-BR, pt-PT
  "Obter ajuda", "Personalizar o Firefox", "Participe", "Sobre nós",
  "Participar",
  // ro
  "Obține ajutor", "Personalizează Firefox", "Implică-te", "Despre noi",
  // ru
  "Получить помощь", "Настроить Firefox", "Присоединиться", "О нас",
  // sv-SE
  "Få hjälp", "Anpassa Firefox", "Engagera dig",
  // tr
  "Yardım Alın", "Firefox’u Özelleştirin", "Katkıda Bulunun", "Hakkımızda",
  // uk
  "Отримати допомогу", "Налаштувати Firefox", "Долучитися", "Про нас",
  // vi
  "Nhận trợ giúp", "Tùy biến Firefox", "Tham gia", "Giới thiệu về chúng tôi",
  // zh-CN, zh-TW
  "获取帮助", "定制 Firefox", "参与进来", "关于我们",
  "取得幫助", "自訂 Firefox", "參與我們", "關於我們",
]);

/** Whether an address is one of Firefox's default bookmarks, any language. */
export function isFirefoxDefaultPage(url) {
  return typeof url === "string" && FIREFOX_DEFAULT_PAGE.test(url);
}

/**
 * RC18 (Thomas: Firefox's default bookmarks still came in from his Zen
 * profile). Zen and Firefox change lastModified behind the user's back
 * (places maintenance, sync, a move of the folder), so "untouched" missed
 * them. The rule now, for one bookmark of a Firefox-family profile:
 *
 *  - its address is of Firefox's default set (isFirefoxDefaultPage: the
 *    help, customize, contribute and about pages, Getting Started, any
 *    language prefix, http or https, utm_ fields only), and
 *  - it sits where Firefox puts the set: in a folder titled "Mozilla
 *    Firefox" (its title in every language) or a folder that holds nothing
 *    but that set; or, for Getting Started, on the toolbar itself, and
 *  - its title is Firefox's own for it, in any language
 *    (FIREFOX_DEFAULT_TITLES), or it was never modified (a language whose
 *    titles are not listed).
 *
 * Then it is Firefox's and stays behind. Anything else comes in: a Mozilla
 * page the user bookmarked in their own folder or on the toolbar, a default
 * the user renamed (a title of their own, modified since), a folder of the
 * user's that also holds the set's pages among their own bookmarks.
 * `folder` is the bookmark's parent row and `siblings` its bookmarks.
 */
export function isFirefoxDefaultBookmark(node, folder, siblings = []) {
  if (node?.type !== 1 || !isFirefoxDefaultPage(node.url)) return false;
  const inDefaultFolder = folder?.type === 2 &&
    (folder.title === FIREFOX_DEFAULT_FOLDER ||
      (siblings.length > 0 &&
        siblings.every((s) => s.type !== 1 || isFirefoxDefaultPage(s.url))));
  const onToolbar = folder?.guid === "toolbar_____" &&
    /\/firefox\/central\/?$/.test(node.url.split("?")[0]);
  if (!inDefaultFolder && !onToolbar) return false;
  const title = (node.title ?? "").trim();
  if (FIREFOX_DEFAULT_TITLES.has(title)) return true;
  return typeof node.modified === "number" && node.modified === node.added;
}

/**
 * RC18, once per profile (HuneBookmarkDefaults.sys.mjs): what to take out
 * of a Hune profile that already holds Firefox's default folder, brought by
 * an import before RC18 (or made by an old Firefox-family profile). Only the
 * proven case: a folder titled "Mozilla Firefox" that holds bookmarks and
 * nothing else, every one of them an address of the default set with
 * Firefox's own title for it, none ever visited in Hune. Then the folder
 * and its bookmarks go; any doubt (a subfolder, a page of the user's, a
 * renamed one, a visit) leaves the whole folder as it is.
 * `rows`: { guid, type, parent (guid), title, url, visits }.
 * Returns the guids to remove, bookmarks first, then their folders.
 */
export function mozillaDefaultsToRemove(rows) {
  const kids = new Map();
  for (const r of rows) {
    if (!kids.has(r.parent)) kids.set(r.parent, []);
    kids.get(r.parent).push(r);
  }
  const out = { bookmarks: [], folders: [] };
  for (const folder of rows) {
    if (folder.type !== 2 || folder.title !== FIREFOX_DEFAULT_FOLDER) continue;
    const inside = kids.get(folder.guid) ?? [];
    const proven = inside.length > 0 && inside.every((b) =>
      b.type === 1 && isFirefoxDefaultPage(b.url) &&
      FIREFOX_DEFAULT_TITLES.has((b.title ?? "").trim()) && !(b.visits > 0)
    );
    if (!proven) continue;
    out.bookmarks.push(...inside.map((b) => b.guid));
    out.folders.push(folder.guid);
  }
  return out;
}

/**
 * The bookmark trees to insert, from the rows of a Firefox-family
 * moz_bookmarks ({ id, type, parent, title, guid, added, url }, ordered by
 * parent and position). Type 1 is a bookmark, 2 a folder; separators are
 * left behind, and so are addresses that are not web or file ones and
 * empty folders. An address Hune already had (`known`, read before the
 * import) is skipped, so importing twice adds nothing; an address the
 * source keeps in two folders stays in both, as the user filed it.
 * Firefox's default bookmarks are left behind (isFirefoxDefaultBookmark;
 * `modified` is the row's lastModified).
 * `types` are Places' TYPE_BOOKMARK and TYPE_FOLDER.
 * Returns { roots: [[sourceGuid, children]], count }.
 */
export function geckoBookmarkTree(rows, known, types) {
  const children = new Map();
  for (const node of rows) {
    if (!children.has(node.parent)) children.set(node.parent, []);
    children.get(node.parent).push(node);
  }
  const byId = new Map(rows.map((n) => [n.id, n]));
  let count = 0;
  const tree = (node) => {
    const date = node.added ? new Date(Math.floor(node.added / 1000)) : new Date();
    if (node.type === 1) {
      if (
        !node.url || !/^(https?|ftp|file):/i.test(node.url) || known.has(node.url) ||
        isFirefoxDefaultBookmark(
          node,
          byId.get(node.parent),
          children.get(node.parent) ?? [],
        )
      ) {
        return null;
      }
      count++;
      return { type: types.bookmark, url: node.url, title: node.title ?? "", dateAdded: date };
    }
    if (node.type === 2) {
      const kids = (children.get(node.id) ?? []).map(tree).filter(Boolean);
      if (!kids.length) return null;
      return { type: types.folder, title: node.title ?? "", dateAdded: date, children: kids };
    }
    return null;
  };
  const roots = [];
  for (const guid of GECKO_BOOKMARK_ROOTS) {
    const root = rows.find((n) => n.guid === guid);
    if (!root) continue;
    const kids = (children.get(root.id) ?? []).map(tree).filter(Boolean);
    if (kids.length) roots.push([guid, kids]);
  }
  return { roots, count };
}

/**
 * Imports the visits of a source's history without ever holding the whole
 * of it: it asks for `HISTORY_PAGE_ROWS` rows at a time, newest first,
 * inserts them in batches and gives the thread back (`yieldNow`) between
 * every step, so the interface keeps drawing.
 *
 *  - fetchRows(since, after, limit): [{ id, url, title, date, type }], in
 *    the order (date, id) descending, date in microseconds, strictly after
 *    the cursor `after` = { date, id } in that order. Paging on the pair
 *    keeps every visit, even when several share the date at a page's edge.
 *  - insertMany(pages) / insert(page): Places' history insertion.
 *  - transitions: the valid visit types and the one to use for the others.
 *  - onProgress(addedSoFar)
 * Resolves to the number of pages added.
 */
/** @param {{ days?: number | null, onProgress?: (n: number) => void, [k: string]: any }} options */
export async function importHistory({
  days = HISTORY_DAYS_DEFAULT,
  now = Date.now(),
  fetchRows,
  insertMany,
  insert,
  transitions,
  yieldNow = () => new Promise((r) => setTimeout(r, 0)),
  onProgress = () => {},
}) {
  const since = historySince(days, now);
  const valid = new Set(Object.values(transitions.all));
  const seen = new Map();
  const counted = new Set();
  let after = { date: Number.MAX_SAFE_INTEGER, id: Number.MAX_SAFE_INTEGER };
  let added = 0;
  for (;;) {
    const rows = await fetchRows(since, after, HISTORY_PAGE_ROWS);
    if (!rows.length) break;
    const pages = new Map();
    for (const r of rows) {
      const url = r.url;
      if (!VALID_URL.test(url) || url.length > 65536 || !URL.canParse(url)) {
        continue;
      }
      const n = seen.get(url) ?? 0;
      if (n >= MAX_VISITS_PER_PAGE) continue;
      seen.set(url, n + 1);
      let page = pages.get(url);
      if (!page) {
        page = { url, title: r.title ?? undefined, visits: [] };
        pages.set(url, page);
      }
      page.visits.push({
        date: new Date(Math.min(Math.floor(r.date / 1000), now)),
        transition: valid.has(r.type) ? r.type : transitions.link,
      });
    }
    const list = [...pages.values()];
    for (let i = 0; i < list.length; i += INSERT_BATCH) {
      const batch = list.slice(i, i + INSERT_BATCH);
      try {
        await insertMany(batch);
        for (const page of batch) {
          if (!counted.has(page.url)) counted.add(page.url);
        }
        added = counted.size;
      } catch (_) {
        // One bad page rejects its whole batch: put them in one by one.
        for (const page of batch) {
          try {
            await insert(page);
            counted.add(page.url);
            added = counted.size;
          } catch (_) { /* skipped */ }
        }
      }
      onProgress(added);
      await yieldNow();
    }
    const last = rows[rows.length - 1];
    after = { date: last.date, id: last.id };
    if (rows.length < HISTORY_PAGE_ROWS) break;
    await yieldNow();
  }
  return added;
}

// ---------------------------------------------------------- extensions

const AMO_HOSTS = new Set(["addons.mozilla.org", "addons.cdn.mozilla.net"]);

/**
 * Every extension a Firefox-family profile's extensions.json lists that the
 * user installed (not the browser's own, not themes, not hidden or
 * temporary ones), disabled ones included and marked:
 * [{ id, name, disabled, icon, root, fromAmo }]. `icon` is the path of its
 * icon nearest 48 px inside the package, `root` the package's address
 * (jar:file:...xpi!/ or a folder), `fromAmo` whether it was installed from
 * addons.mozilla.org.
 */
export function firefoxExtensionList(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (_) {
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const a of Array.isArray(data?.addons) ? data.addons : []) {
    if (a?.type !== "extension" || a.location !== "app-profile") continue;
    if (a.hidden || a.temporary) continue;
    const id = typeof a.id === "string" ? a.id : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = String(a.defaultLocale?.name || a.name || id);
    out.push({
      id,
      name,
      disabled: Boolean(a.userDisabled || a.softDisabled),
      icon: bestIcon(a.icons),
      root: typeof a.rootURI === "string" ? a.rootURI : "",
      fromAmo: isAmoUrl(a.sourceURI ?? ""),
    });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}

/**
 * The enabled extensions of a Firefox-family profile: [{ id, name }].
 */
export function firefoxExtensions(jsonText) {
  return firefoxExtensionList(jsonText).filter((e) => !e.disabled)
    .map(({ id, name }) => ({ id, name }));
}

/** The path of the icon nearest 48 px in a manifest's `icons`, or "". */
export function bestIcon(icons) {
  if (!icons || typeof icons !== "object") return "";
  let best = "";
  let gap = Infinity;
  for (const [size, file] of Object.entries(icons)) {
    if (typeof file !== "string" || !file) continue;
    const g = Math.abs((Number(size) || 0) - 48);
    if (g < gap) {
      gap = g;
      best = file;
    }
  }
  return best.replace(/^\/+/, "");
}

/** The addons.mozilla.org API address of an extension, by its id. */
export function amoApiUrl(id) {
  return `https://addons.mozilla.org/api/v5/addons/addon/${
    encodeURIComponent(id)
  }/`;
}

/** True for an https address on addons.mozilla.org or its CDN. */
export function isAmoUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && AMO_HOSTS.has(u.hostname);
  } catch (_) {
    return false;
  }
}

/** The .xpi address in an AMO API answer, or null if it is not from AMO. */
export function amoPackageUrl(answer) {
  const url = answer?.current_version?.file?.url;
  return typeof url === "string" && isAmoUrl(url) ? new URL(url).href : null;
}

// Installing the ticked extensions (HuneImportExtensions.sys.mjs runs this).
const XPI_MIME = "application/x-xpinstall";

/**
 * "installed", "already", "unavailable" (not on addons.mozilla.org),
 * "refused" (an address outside addons.mozilla.org), "mismatch" (the
 * package is another add-on: cancelled), "cancelled" (the user said no in
 * the panel) or "failed".
 *
 * deps: AddonManager, fetch, browser (the tab that shows the panel) and
 * principal (the installing principal).
 */
export async function installOne(id, deps) {
  const found = await amoInstall(id, deps);
  if (typeof found === "string") return found;
  return await watchInstall(found, id, () =>
    deps.AddonManager.installAddonFromWebpage(
      XPI_MIME,
      deps.browser,
      deps.principal,
      found,
    ));
}

/**
 * The same as installOne without the permissions panel: for the welcome
 * tour's Extensions step, whose list the user ticked one by one, and which
 * runs in a window with no tab for a panel (as uBlock Origin's install from
 * the same tour). Mozilla's signature is checked by the add-on manager and
 * the add-on must carry the id asked for, as above.
 */
export async function installQuietly(id, deps) {
  const found = await amoInstall(id, deps);
  if (typeof found === "string") return found;
  return await watchInstall(found, id, () => found.install());
}

/** An AddonInstall from addons.mozilla.org for `id`, or a result string. */
async function amoInstall(id, deps) {
  if (await deps.AddonManager.getAddonByID(id)) return "already";

  const res = await deps.fetch(amoApiUrl(id), { credentials: "omit" });
  if (!res.ok) return "unavailable";
  if (!isAmoUrl(res.url)) return "refused";
  const packageUrl = amoPackageUrl(await res.json());
  if (!packageUrl) return "unavailable";

  // The package address may redirect (to the CDN): follow it here and keep
  // the final address, which has to be Mozilla's too.
  const head = await deps.fetch(packageUrl, {
    method: "HEAD",
    credentials: "omit",
  });
  if (!head.ok) return "unavailable";
  if (!isAmoUrl(head.url)) return "refused";

  const install = await deps.AddonManager.getInstallForURL(head.url, {
    telemetryInfo: { source: "hune-import" },
  });
  return install ?? "failed";
}

function watchInstall(install, id, begin) {
  return new Promise((resolve) => {
    let mismatch = false;
    const cancelled = () => resolve(mismatch ? "mismatch" : "cancelled");
    install.addListener({
      // The add-on is known once downloaded, before the panel and before
      // anything is installed.
      onDownloadEnded(inst) {
        if (inst.addon?.id !== id) {
          mismatch = true;
          inst.cancel();
        }
      },
      onDownloadCancelled: cancelled,
      onInstallCancelled: cancelled,
      onDownloadFailed: () => resolve("failed"),
      onInstallFailed: () => resolve(mismatch ? "mismatch" : "failed"),
      onInstallEnded: () => resolve("installed"),
    });
    try {
      const p = begin();
      // install() rejects when cancelled: the listener has answered.
      p?.catch?.(() => {});
    } catch (_) {
      resolve("failed");
    }
  });
}

/**
 * A Chromium extension's display name from its manifest and, when the name
 * is a message key (__MSG_appName__), its _locales/<lang>/messages.json.
 * Null when it has no readable name or is a theme.
 */
export function chromiumExtensionName(manifest, messages) {
  if (!manifest || typeof manifest !== "object" || manifest.theme) return null;
  const raw = manifest.name;
  if (typeof raw !== "string") return null;
  const m = /^__MSG_(.+)__$/.exec(raw);
  if (!m) return raw.trim() || null;
  if (!messages || typeof messages !== "object") return null;
  const key = Object.keys(messages).find((k) =>
    k.toLowerCase() === m[1].toLowerCase()
  );
  const text = key ? messages[key]?.message : null;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

// ---------------------------------------------------------- extension offer

/**
 * Extensions of Chromium browsers that have a version on
 * addons.mozilla.org (RC6, A10): [AMO id, name, Chrome Web Store ids, other
 * names]. Hand-made from the two stores' public pages; a wrong id costs
 * nothing (the install asks addons.mozilla.org, which answers "not found",
 * and the package must carry the id asked for). Matched by store id, then
 * by name.
 */
export const AMO_EQUIVALENTS = [
  ["uBlock0@raymondhill.net", "uBlock Origin", ["cjpalhdlnbpafiamejdnhcphjbkeiagm", "odfafepnkmbhccpbejgmiehpchacaeak"], []],
  ["uBOLite@raymondhill.net", "uBlock Origin Lite", ["ddkjiahejlhfcafbddmgiahcphecmpfh"], []],
  ["{446900e4-71c2-419f-a6a7-df9c091e268b}", "Bitwarden", ["nngceckbapebfimnlniiiahkandclblb", "jbkfoedolllekgbhcbcoahefnbanhhlh"], ["Bitwarden Password Manager", "Bitwarden - Free Password Manager"]],
  ["{d634138d-c276-4fc8-924b-40a0ea21d284}", "1Password", ["aeblfdkhhhdcdjpifhhbdiojplfjncoa", "dppgmdbiimibapkepcbdbmkaabgiofem"], ["1Password – Password Manager", "1Password - Password Manager"]],
  ["78272b6fa58f4a1abaac99321d503a20@proton.me", "Proton Pass", ["ghmbeldphafepmbegfdlkpapadhbakde"], ["Proton Pass: Free Password Manager"]],
  ["support@lastpass.com", "LastPass", ["hdokiejnpimakedhajhdlcegeplioahd"], ["LastPass: Free Password Manager"]],
  ["addon@darkreader.org", "Dark Reader", ["eimadpbcbfnmbkopoojfekhnkhdbieeh", "ifoakfbpdcdoeenechcleahebpibofpc"], []],
  ["jid1-MnnxcxisBPnSXQ@jetpack", "Privacy Badger", ["pkehgijcmpdhfbdbbnkijodmdjhbjlgp", "mkejgcgkdlddbggjhhflekkondicpnop"], []],
  ["87677a2c52b84ad3a151a4a72f5bd3c4@jetpack", "Grammarly", ["kbfnbcaeplbcioakkpcpgfkobkghlhen", "cnlefmmeadmemmdciolhbnfeacpdfbkd"], ["Grammarly: AI Writing and Grammar Checker App"]],
  ["{762f9885-5a13-4abd-9c77-433dcd38b8fd}", "Return YouTube Dislike", ["gebbhagfogifgggkldgodflihgfeippi"], []],
  ["sponsorBlocker@ajay.app", "SponsorBlock", ["mnjggcdmjocbbbhaepdhchncahnbgone"], ["SponsorBlock for YouTube - Skip Sponsorships"]],
  ["firefox@ghostery.com", "Ghostery", ["mlomiejdfkolichcflejclcbmpeaniij"], ["Ghostery Tracker & Ad Blocker"]],
  ["{d10d0bf8-f5b5-c8b4-a8b2-2b9879e08c5d}", "Adblock Plus", ["cfhdojbkjhnklbpkdaibdccddilifddb", "gmgoamodcdcjnbaobigkjelfplakmdhh"], ["Adblock Plus - free ad blocker"]],
  ["jid1-NIfFY2CA8fy1tg@jetpack", "AdBlock", ["gighmmpiobklfepjocnamgkkbiglidom", "ndcileolkflehcjpmjnfbnaibdcgglog"], ["AdBlock — block ads across the web"]],
  ["firefox@tampermonkey.net", "Tampermonkey", ["dhdgffkkebhmkfjojejmpbldmpobfkfo", "iikmkjmpaadaobahmlepeloendndfphd"], []],
  ["{aecec67f-0d10-4fa7-b7c7-609a2db280cf}", "Violentmonkey", ["jinjaccalgkegednnccohejagnlnfdag", "eeagobfjdenkkddmbclomhiblgggliao"], []],
  ["{7a7a4a92-a2a0-41d1-9fd7-1e92480d612d}", "Stylus", ["clngdbkpkpeebahjckkjfobafhncgmne"], []],
  ["jid1-ZAdIEUB7XOzOJw@jetpack", "DuckDuckGo Privacy Essentials", ["bkdgflcldnnnapblkhphbgpggdiikppg"], []],
  ["{d7742d87-e61d-4b78-b8a1-b469842139fa}", "Vimium", ["dbepggeogbaibhgnhhndojpepiihcmeb"], ["Vimium C"]],
  ["@react-devtools", "React Developer Tools", ["fmkadmapgofadopljbjfkapdkoienihi", "gpphkfbcpidddadnkolkpfckpihlkkil"], []],
  ["jid1-KKzOGWgsW3Ao4Q@jetpack", "I don't care about cookies", ["fihnjjcciajhdojfnbdddfaoknhalnja"], []],
  ["{74145f27-f039-47ce-a470-a662b129930a}", "ClearURLs", ["lckanjgmijmafbedllaakclkaicjfmnk"], []],
  ["zotero@chnm.gmu.edu", "Zotero Connector", ["ekhagklcjbdpajgpjgmbionohlpdbjgc"], []],
  ["wappalyzer@crunchlabz.com", "Wappalyzer", ["gppongmhjkpfnbhagpmjfkannfbllamg"], ["Wappalyzer - Technology profiler"]],
];

/** A name as compared: lower case, letters and digits only. */
export function extensionKey(name) {
  return String(name ?? "").toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "");
}

const EQUIVALENT_BY_STORE = new Map();
const EQUIVALENT_BY_NAME = new Map();
for (const [amoId, name, storeIds, others] of AMO_EQUIVALENTS) {
  const entry = { amoId, name };
  for (const sid of storeIds) EQUIVALENT_BY_STORE.set(sid, entry);
  for (const n of [name, ...others]) EQUIVALENT_BY_NAME.set(extensionKey(n), entry);
}

/** The addons.mozilla.org version of a Chromium extension, or null. */
export function amoEquivalent({ storeId, name }) {
  return EQUIVALENT_BY_STORE.get(storeId) ??
    EQUIVALENT_BY_NAME.get(extensionKey(name)) ?? null;
}

/**
 * A Chromium extension from its folder's manifest: { storeId, name, icon }
 * or null (a theme, an app, a built-in component, no readable name).
 */
export function chromiumExtension(storeId, manifest, messages) {
  const name = chromiumExtensionName(manifest, messages);
  if (!name) return null;
  // Hosted and packaged apps are not extensions.
  if (manifest.app) return null;
  return { storeId: String(storeId ?? ""), name, icon: bestIcon(manifest.icons) };
}

/**
 * The rows of the Extensions step (RC6, A10), from what a profile holds:
 * `gecko` (firefoxExtensionList) or `chromium` (chromiumExtension list).
 * Each row: { key, name, icon, kind, amoId, equivalent, checked }, where
 * kind is
 *   "direct"     a Firefox-family extension: the same one from
 *                addons.mozilla.org (ticked unless it was disabled);
 *   "equivalent" a Chromium extension whose addons.mozilla.org version is
 *                known (ticked; `equivalent` names it);
 *   "installed"  already in Hune (greyed);
 *   "none"       no version for Hune is known (greyed).
 * Tickable rows first, then by name; one row per addons.mozilla.org id.
 *
 * @param {{ gecko?: any[], chromium?: any[] }} lists
 * @param {string[]} [installed]
 */
export function extensionOffer({ gecko = [], chromium = [] }, installed = []) {
  const have = new Set(installed);
  const rows = [];
  const taken = new Set();
  for (const e of gecko) {
    const already = have.has(e.id);
    if (taken.has(e.id)) continue;
    taken.add(e.id);
    rows.push({
      key: e.id,
      name: e.name,
      icon: e.icon ?? "",
      root: e.root ?? "",
      kind: already ? "installed" : "direct",
      amoId: e.id,
      equivalent: null,
      checked: !already && !e.disabled,
    });
  }
  for (const e of chromium) {
    const eq = amoEquivalent(e);
    const already = eq && have.has(eq.amoId);
    if (eq && taken.has(eq.amoId)) continue;
    if (eq) taken.add(eq.amoId);
    rows.push({
      key: e.storeId || e.name,
      name: e.name,
      icon: e.icon ?? "",
      dir: e.dir ?? "",
      kind: !eq ? "none" : already ? "installed" : "equivalent",
      amoId: eq?.amoId ?? null,
      equivalent: eq?.name ?? null,
      checked: Boolean(eq && !already),
    });
  }
  const rank = (r) => (r.kind === "direct" || r.kind === "equivalent" ? 0 : 1);
  return rows.sort((a, b) =>
    rank(a) - rank(b) || a.name.localeCompare(b.name)
  );
}

/** The ids to install: the ticked rows that can be. */
export function extensionsToInstall(rows, ticked) {
  const want = new Set(ticked);
  return [
    ...new Set(
      rows.filter((r) =>
        want.has(r.key) && (r.kind === "direct" || r.kind === "equivalent")
      ).map((r) => r.amoId),
    ),
  ];
}

/** Rows whose name holds `query` (any case, accents ignored), in order. */
export function filterExtensions(rows, query) {
  const q = extensionKey(query);
  return q ? rows.filter((r) => extensionKey(r.name).includes(q)) : rows;
}

/** Names, sorted and without doubles. */
export function uniqueNames(names) {
  return [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------- progress

/**
 * Where an icon pass is for the page (RC10, A3 and A4): "idle" before it
 * starts, "counting" while it runs, "finishing" once most sites are done (the
 * last ones are the slow ones: the count may sit a long while near the
 * total), "done" when it has ended.
 */
export function iconPassPhase({ running, runs, done, total }) {
  if (running) return total > 0 && done / total >= 0.9 ? "finishing" : "counting";
  return runs > 0 ? "done" : "idle";
}

/**
 * The phase of the icon row of the welcome tour's list (RC14, P1): "waiting"
 * with the other rows until the bookmarks are in, then the pass's own.
 */
export function iconRowPhase(state, waiting) {
  return waiting ? "waiting" : iconPassPhase(state);
}

/**
 * The count the icon row shows for a phase: sites done (found once it has
 * ended) out of the total, or null when there is nothing to count.
 */
export function iconRowCount({ found, done, total }, phase) {
  if (phase === "waiting" || !total) return null;
  return { n: phase === "done" ? found : done, total };
}

/**
 * The state the Icons row shows, the other rows' states (RC14, Thomas's
 * last test): its mark waits with them, turns while the pass runs, checks
 * once it has ended; skipped when the bookmarks did not come in; none
 * before the import (its box shows).
 */
export function iconRowState(phase, running) {
  if (phase === "waiting" || phase === "skipped") return phase;
  if (running) return "running";
  return phase === "done" ? "done" : "";
}

/**
 * The state a row of the import shows for a step's report: `ok` is null
 * while it runs, "skipped", true or false.
 */
export function rowState(ok) {
  if (ok === null) return "running";
  if (ok === "skipped") return "skipped";
  return ok ? "done" : "failed";
}

/**
 * What the welcome tour's Continue does on the import step (RC16): imports
 * only a browser that is chosen, not yet imported from in this choice, with
 * something ticked (the Icons row alone brings nothing). Otherwise it goes
 * on: after "Change browser", after Back to an import that ran, or with
 * nothing found.
 */
export function importStepAction({ sources, chosen, done, ticked }) {
  return sources > 0 && chosen && !done && ticked.some((k) => k !== "icons")
    ? "import"
    : "continue";
}

/** The previous imports of the tour, as "Already imported from" names them. */
export function importedNames(names) {
  return [...new Set(names.filter(Boolean))].join(", ");
}

/**
 * The last line of an import, from its rows ({ state, count }): the items
 * that came in (the counted ones), the steps that failed, the steps done,
 * and whether any row is still waiting or running.
 */
export function summarize(rows) {
  let items = 0;
  let failed = 0;
  let done = 0;
  let open = 0;
  for (const r of rows) {
    if (r.state === "done") {
      done++;
      if (Number.isFinite(r.count)) items += r.count;
    } else if (r.state === "failed") failed++;
    else if (r.state === "waiting" || r.state === "running") open++;
  }
  return { items, failed, done, open };
}

// ---------------------------------------------------------- passwords

/**
 * The passwords that come from a CSV export. Building it opens nothing:
 * the step starts as "skipped" and the picker opens only when the user
 * clicks the button that calls `choose()`.
 *
 *  - pick(): path of the chosen file, or null if none was chosen.
 *  - importCsv(path): { added, updated }
 *  - report(kind, state, detail): state is "skipped", null (running), true
 *    or false.
 */
export function createPasswordStep({ pick, importCsv, report, text }) {
  report("passwords", "skipped", text.skipped);
  return {
    async choose() {
      const path = await pick();
      if (!path) {
        report("passwords", "skipped", text.skipped);
        return null;
      }
      report("passwords", null);
      try {
        const r = await importCsv(path);
        report("passwords", true, r.added + r.updated);
        return { path, ...r };
      } catch (_) {
        report("passwords", false, text.unreadable);
        return null;
      }
    },
  };
}

// ---------------------------------------------------------- favicons

export const ICON_MAX_BYTES = 256 * 1024;
// Part of the import itself (RC6, A3): many sites at once, no pause between
// them; each site has short timeouts (HuneIconFinder.sys.mjs).
export const ICON_CONCURRENCY = 12;
export const ICON_GAP_MS = 0;

/** Tests only: lets the icon requests reach this machine's own servers. */
export const ALLOW_LOCAL_ICONS_PREF = "hune.test.allowLocalIcons";

/**
 * Whether a host may be asked for an icon: a name on the public web or a
 * public address. Never this machine, a private or link-local address, a
 * one-label (intranet) name, or `.local`, `.internal`, `.lan`, `.localhost`
 * and `.home.arpa` names: a bookmark must not make the browser send a
 * request into the user's own network.
 */
export function isPublicHost(hostname) {
  const host = String(hostname).toLowerCase().replace(/\.$/, "");
  if (!host || host.includes(":") || host.startsWith("[")) return false;
  if (IPV4.test(host)) return isPublicIPv4(host);
  if (!host.includes(".")) return false;
  return !/(^|\.)(localhost|local|internal|lan|home\.arpa|intranet|corp)$/
    .test(host);
}

const IPV4 = /^\d+\.\d+\.\d+\.\d+$/;

function isPublicIPv4(address) {
  const [a, b] = address.split(".").map(Number);
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** The eight 16-bit groups of an IPv6 address, or null. */
function ipv6Groups(address) {
  let text = address;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail) {
    const [a, b, c, d] = tail[1].split(".").map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return null;
    text = text.slice(0, -tail[1].length) +
      `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const part = (s) => (s ? s.split(":") : []);
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...rest];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

/** The IPv4 address an IPv6 one carries (mapped, NAT64), or "". */
function embeddedIPv4(g) {
  const mapped = g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff;
  const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0);
  if (!mapped && !nat64) return "";
  return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
}

/**
 * Whether a resolved address (IPv4 or IPv6, as the resolver gives it) is on
 * the public internet: never this machine, a private, link-local, unique
 * local, multicast or reserved range.
 */
export function isPublicAddress(address) {
  const ip = String(address).toLowerCase().replace(/^\[|\]$/g, "")
    .replace(/%.*$/, "");
  if (IPV4.test(ip)) return isPublicIPv4(ip);
  const g = ipv6Groups(ip);
  if (!g) return false;
  const v4 = embeddedIPv4(g);
  if (v4) return isPublicIPv4(v4);
  if (g.slice(0, 7).every((n) => n === 0)) return false; // :: and ::1
  return !(
    (g[0] & 0xfe00) === 0xfc00 || // unique local
    (g[0] & 0xffc0) === 0xfe80 || // link-local
    (g[0] & 0xffc0) === 0xfec0 || // site-local
    (g[0] & 0xff00) === 0xff00 || // multicast
    (g[0] === 0x2001 && g[1] === 0x0db8) || // documentation
    (g[0] === 0x0100 && g.slice(1, 4).every((n) => n === 0)) // discard
  );
}

/** This machine only: 127.x.x.x, ::1 and their mapped form. */
export function isLoopbackAddress(address) {
  const ip = String(address).toLowerCase().replace(/^\[|\]$/g, "")
    .replace(/%.*$/, "");
  if (IPV4.test(ip)) return /^127\./.test(ip);
  const g = ipv6Groups(ip);
  if (!g) return false;
  const v4 = embeddedIPv4(g);
  if (v4) return /^127\./.test(v4);
  return g.slice(0, 7).every((n) => n === 0) && g[7] === 1;
}

/**
 * Whether every address a host resolved to may be asked: all public, or,
 * with the test allowance, all on this machine. Nothing resolved: no.
 */
export function addressesAllowed(addresses, allowLocal = false) {
  if (!Array.isArray(addresses) || !addresses.length) return false;
  return addresses.every((a) =>
    isPublicAddress(a) || (allowLocal && isLoopbackAddress(a))
  );
}

/**
 * The addresses `host` resolves to, through Gecko's own resolver (its
 * cache, its DNS over HTTPS), or null when it does not resolve or outside
 * Gecko.
 */
export function resolveHost(host) {
  if (typeof Services === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      Services.dns.asyncResolve(
        host,
        Ci.nsIDNSService.RESOLVE_TYPE_DEFAULT,
        0,
        null,
        {
          QueryInterface: ChromeUtils.generateQI(["nsIDNSListener"]),
          onLookupComplete(_request, record, status) {
            if (!Components.isSuccessCode(status) || !record) {
              resolve(null);
              return;
            }
            try {
              const addr = record.QueryInterface(Ci.nsIDNSAddrRecord);
              const out = [];
              while (addr.hasMore()) out.push(addr.getNextAddrAsString());
              resolve(out);
            } catch (_) {
              resolve(null);
            }
          },
        },
        Services.tm.currentThread,
        {},
      );
    } catch (_) {
      resolve(null);
    }
  });
}

/**
 * Whether an icon request, or a redirect hop of one, may go to this host,
 * by its name (iconRequestAllowed) and then by the addresses it resolves
 * to (verifier RC6 5): a public name that points at this machine or the
 * user's network (a rebinding domain, *.nip.io) is refused before any
 * request is sent. An address literal needs no lookup. `resolve` is for
 * tests. Left: a name whose answer changes between this lookup and the
 * request's own (Gecko's DNS cache serves both, so only past its expiry).
 */
export async function hostAllowed(
  scheme,
  host,
  allowLocal = false,
  resolve = resolveHost,
) {
  if (!iconRequestAllowed(scheme, host, allowLocal)) return false;
  const bare = String(host).toLowerCase().replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (IPV4.test(bare) || bare.includes(":")) return true;
  return addressesAllowed(await resolve(bare), allowLocal);
}

/** This machine only: 127.x.x.x, ::1 and `localhost` names. */
export function isLoopbackHost(hostname) {
  const host = String(hostname).toLowerCase().replace(/\.$/, "")
    .replace(/^\[(.*)\]$/, "$1");
  return host === "localhost" || host.endsWith(".localhost") ||
    host === "::1" || /^127\.\d+\.\d+\.\d+$/.test(host);
}

/**
 * Whether an icon request, or a redirect hop of one, may go to this address:
 * http(s) to a public host. The test allowance (`allowLocal`) adds this
 * machine's own servers only, never a private or link-local address, so a
 * redirect into the local network is refused in tests too.
 */
export function iconRequestAllowed(scheme, host, allowLocal = false) {
  return (scheme === "https" || scheme === "http") &&
    (isPublicHost(host) || (allowLocal && isLoopbackHost(host)));
}

/**
 * A response's body, at most `max` bytes: refused at once when its
 * content-length is larger, and cut off (null) as soon as the stream goes
 * past the limit, so a huge answer is never held in memory.
 * Resolves to { bytes, type } or null.
 */
export async function readBounded(res, max = ICON_MAX_BYTES) {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel();
    return null;
  }
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  if (!size) return null;
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { bytes, type: res.headers.get("content-type") ?? "" };
}

/** setTimeout and clearTimeout: the modules' global has neither. */
function timers() {
  return typeof ChromeUtils === "undefined"
    ? globalThis
    : ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
}

/**
 * An abort signal that fires after `ms`, or when `parent` aborts. Not
 * AbortSignal.timeout: it needs a window, and the modules have none.
 * Call done() when the request is over.
 */
export function withTimeout(ms, parent) {
  const { setTimeout, clearTimeout } = timers();
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  if (parent?.aborted) control.abort();
  else parent?.addEventListener("abort", () => control.abort(), { once: true });
  return { signal: control.signal, done: () => clearTimeout(timer) };
}

/** `data:` address of an icon's bytes. */
export function dataUrlOf(bytes, type) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${type.split(";")[0]};base64,${btoa(binary)}`;
}

/**
 * The icons a page declares: its <link rel="icon">, "shortcut icon" and
 * "apple-touch-icon" tags, as absolute addresses, the best first (an SVG, then
 * the size nearest 32 pixels, an Apple touch icon last). Only http and https.
 * Reads tags with a pattern, not a parser: the answer is untrusted text and
 * nothing of it is run.
 *
 * @param {string} html
 * @param {string} base the page's address
 * @returns {string[]}
 */
export function parseIconLinks(html, base) {
  const found = [];
  for (const tag of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const attr = (name) =>
      tag[0].match(new RegExp(String.raw`\b${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`, "i"))
        ?.slice(1).find((v) => v !== undefined);
    const rel = (attr("rel") ?? "").toLowerCase().split(/\s+/);
    const touch = rel.includes("apple-touch-icon") ||
      rel.includes("apple-touch-icon-precomposed");
    if (!touch && !rel.includes("icon")) continue;
    const href = attr("href");
    if (!href || /^data:/i.test(href)) continue;
    let url;
    try {
      url = new URL(href.replace(/&amp;/g, "&"), base);
    } catch (_) {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    const size = Number((attr("sizes") ?? "").match(/(\d+)x\d+/i)?.[1]) || 0;
    const svg = /\.svg($|\?)/i.test(url.pathname) ||
      /svg/i.test(attr("type") ?? "");
    // Lower is better.
    const rank = touch ? 3000 + Math.abs(size - 180) : svg ? 0 : size
      ? 1000 + Math.abs(size - 32)
      : 2000;
    found.push([rank, url.href]);
  }
  found.sort((a, b) => a[0] - b[0]);
  return [...new Set(found.map((x) => x[1]))];
}

/**
 * The kind of image in these bytes, or null when they are not one an icon
 * may be (an HTML error page served with a 200 is the usual case). Servers
 * send icons as application/octet-stream or text/plain often enough that the
 * declared type is not trusted.
 */
export function sniffImage(bytes) {
  const b = bytes;
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (b.length < 4) return null;
  if (at(0, 0, 0, 1, 0) || at(0, 0, 0, 2, 0)) return "image/x-icon";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x42, 0x4d)) return "image/bmp";
  const head = new TextDecoder().decode(b.subarray(0, 512)).toLowerCase();
  if (/<svg[\s>]/.test(head) && !/<html[\s>]/.test(head)) return "image/svg+xml";
  return null;
}

/**
 * Whether a redirect from one icon address to another stays on the same
 * site: the same host (with or without "www."), the same port or the
 * scheme's default one (http to https). Any other target could lead anywhere
 * (a tracker, this machine's network), so it is not followed.
 */
export function sameSiteRedirect(from, to) {
  let a, b;
  try {
    a = new URL(from);
    b = new URL(to);
  } catch (_) {
    return false;
  }
  if (b.protocol !== "https:" && b.protocol !== "http:") return false;
  const host = (u) => u.hostname.toLowerCase().replace(/^www\./, "");
  if (host(a) !== host(b)) return false;
  return a.port === b.port ||
    b.port === "" || b.port === (b.protocol === "https:" ? "443" : "80");
}

/**
 * The addresses to try for a site, in order: what the site's own page
 * declares, then the conventional files. At most `max`; /favicon.ico is
 * always among them: a page declaring many icons (every size of an Apple
 * touch icon) used to push it out, and the site got none when those failed.
 */
export function iconCandidates(origin, declared = [], max = 5) {
  const ico = `${origin}/favicon.ico`;
  const list = [
    ...new Set([...declared, ico, `${origin}/apple-touch-icon.png`]),
  ].slice(0, max);
  return list.includes(ico) ? list : [...list.slice(0, max - 1), ico];
}

/**
 * The forms of a site to ask for its icon, in order. https first, then http
 * (the finder exempts these requests from HTTPS-Only, so a site that only
 * answers over http still gives its icon). "www." is added only to a
 * two-label host (example.com) and dropped from a "www." one: a host that
 * already has a subdomain (accounts.example.com) has no www form worth a
 * request. An address, a one-label name or a site on its own port is asked
 * as it is.
 */
export function iconOrigins(origin) {
  let u;
  try {
    u = new URL(origin);
  } catch (_) {
    return [];
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return [];
  if (u.port || !u.hostname.includes(".") || /^[\d.]+$/.test(u.hostname)) {
    return [u.origin];
  }
  const host = u.hostname;
  const alt = host.startsWith("www.")
    ? host.slice(4)
    : host.split(".").length === 2
    ? `www.${host}`
    : null;
  return [
    ...new Set([
      `https://${host}`,
      `http://${host}`,
      ...(alt ? [`https://${alt}`, `http://${alt}`] : []),
    ]),
  ];
}

/**
 * Imported bookmarks arrive without icons. The pages to give one to, per
 * site: public web addresses only (see isPublicHost; `allowLocal` is for
 * tests), grouped by origin so each site is asked once.
 */
export function iconTargets(urls, { allowLocal = false } = {}) {
  const byOrigin = new Map();
  for (const url of urls) {
    let u;
    try {
      u = new URL(url);
    } catch (_) {
      continue;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    if (!allowLocal && !isPublicHost(u.hostname)) continue;
    if (!byOrigin.has(u.origin)) byOrigin.set(u.origin, []);
    byOrigin.get(u.origin).push(u.href);
  }
  return [...byOrigin].map(([origin, pages]) => ({ origin, pages }));
}

/** Why a site gave no icon (iconOutcome), as the icon pass records it. */
export const ICON_FAILURES = ["noIcon", "timeout", "error"];

/**
 * Why the finder found no icon for a site, from what its requests met
 * (`{ answered, timedOut }`): "timeout" when a request or the site's budget
 * ran out (the site was not fully asked), "noIcon" when the site answered
 * (any HTTP status) and none of its answers was an icon, "error" when no
 * request got an answer at all (an unknown name, a refused connection or
 * address, a fault in the finder). Only "noIcon" says the site has none.
 */
export function iconOutcome({ answered = false, timedOut = false } = {}) {
  if (timedOut) return "timeout";
  return answered ? "noIcon" : "error";
}

/**
 * Asks each site once for its icon (`fetchOne(target)`: true or "found"
 * when an icon was stored, else why not, one of ICON_FAILURES; false, a
 * throw or anything else is an "error"), many at a time, and stops at once
 * when the signal aborts. `targets` (from iconTargets) replaces `urls` for
 * a retry of given sites; `onResult(target, ok, outcome)` reports each
 * site. Resolves to { total, found, failed, cancelled }.
 *
 * @param {{ urls?: string[], targets?: { origin: string, pages: string[] }[],
 *   fetchOne: Function, signal?: AbortSignal, onProgress?: Function,
 *   onResult?: Function, concurrency?: number, gapMs?: number,
 *   wait?: Function, allowLocal?: boolean }} options
 */
export async function fetchIcons({
  urls = [],
  targets: given,
  fetchOne,
  signal,
  onProgress,
  onResult,
  concurrency = ICON_CONCURRENCY,
  gapMs = ICON_GAP_MS,
  wait = (ms) => new Promise((r) => timers().setTimeout(r, ms)),
  allowLocal = false,
}) {
  const targets = given ?? iconTargets(urls, { allowLocal });
  const out = { total: targets.length, found: 0, failed: 0, cancelled: false };
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      if (signal?.aborted) {
        out.cancelled = true;
        return;
      }
      const target = targets[next++];
      let outcome = "error";
      try {
        const r = await fetchOne(target);
        outcome = r === true || r === "found"
          ? "found"
          : ICON_FAILURES.includes(r)
          ? r
          : "error";
      } catch (_) {
        if (signal?.aborted) {
          out.cancelled = true;
          return;
        }
      }
      const ok = outcome === "found";
      if (ok) out.found++;
      else out.failed++;
      onResult?.(target, ok, outcome);
      onProgress?.({ done: out.found + out.failed, total: out.total });
      if (gapMs) await wait(gapMs);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, worker),
  );
  if (signal?.aborted && out.found + out.failed < out.total) {
    out.cancelled = true;
  }
  return out;
}

// ------------------------------------------- icons kept by the source browser

/** Icons copied from the source profile: at most this many pages. */
export const SOURCE_ICON_MAX_PAGES = 20000;
const SOURCE_ICON_CHUNK = 300;
// Firefox stores an SVG icon with this width.
const SVG_WIDTH = 65535;

/** Lower is better: an SVG, then the width nearest 32 px, tiny ones last. */
function iconRank(width) {
  const w = Number(width) || 0;
  if (w === SVG_WIDTH) return -1;
  return Math.abs(w - 32) + (w < 16 ? 1000 : 0);
}

/**
 * An icon the source browser stored, when it may be kept: its bytes are an
 * image (sniffImage) of at most `maxBytes`. A source icon whose address is
 * not http or https (an icon the page gave as data) gets the address Places
 * itself uses for those.
 * Returns { iconUrl, bytes, type } or null.
 */
export function storedIcon(iconUrl, data, pageUrl, maxBytes = ICON_MAX_BYTES) {
  if (!data) return null;
  const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data);
  if (!bytes.length || bytes.length > maxBytes) return null;
  const type = sniffImage(bytes);
  if (!type) return null;
  let u = null;
  try {
    u = new URL(iconUrl);
  } catch (_) { /* replaced below */ }
  const web = u && (u.protocol === "https:" || u.protocol === "http:");
  return {
    iconUrl: web ? u.href : `fake-favicon-uri:${pageUrl}`,
    bytes,
    type,
  };
}

/**
 * The root icons (/favicon.ico) that serve a page in a Firefox profile: its
 * host with and without "www.", over https and http, on its own port.
 */
export function rootIconUrls(pageUrl) {
  let u;
  try {
    u = new URL(pageUrl);
  } catch (_) {
    return [];
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return [];
  const bare = u.hostname.replace(/^www\./, "");
  const hosts = [...new Set([u.hostname, bare, `www.${bare}`])];
  const port = u.port ? `:${u.port}` : "";
  const schemes = u.protocol === "https:" ? ["https:", "http:"] : ["http:", "https:"];
  return schemes.flatMap((s) => hosts.map((h) => `${s}//${h}${port}/favicon.ico`));
}

const SOURCE_PAGE_ICONS = {
  gecko: (list) =>
    `SELECT p.page_url, i.icon_url, i.width, i.data
       FROM moz_pages_w_icons p
       JOIN moz_icons_to_pages ip ON ip.page_id = p.id
       JOIN moz_icons i ON i.id = ip.icon_id
      WHERE p.page_url IN (${list})`,
  chromium: (list) =>
    `SELECT m.page_url, f.url AS icon_url, b.width, b.image_data AS data
       FROM icon_mapping m
       JOIN favicons f ON f.id = m.icon_id
       JOIN favicon_bitmaps b ON b.icon_id = f.id
      WHERE m.page_url IN (${list})`,
};

function chunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** `:p0, :p1...` and their values, for an IN list. */
function inList(values) {
  return {
    list: values.map((_, i) => `:p${i}`).join(", "),
    params: Object.fromEntries(values.map((v, i) => [`p${i}`, v])),
  };
}

/**
 * The icons the source browser already holds for `pageUrls`, read from a
 * copy of its icon database: a Firefox-family favicons.sqlite (the page's
 * own icon, else its site's root icon) or a Chromium "Favicons" file. Each
 * page gets the best size its source has (see iconRank). Nothing is fetched
 * and nothing is logged; only web pages are looked up, at most `maxPages`.
 *
 * `query(sql, params, columns)` runs one read and resolves to plain rows
 * holding `columns`.
 * Resolves to Map(pageUrl -> { iconUrl, bytes, type }).
 *
 * @param {"gecko" | "chromium"} family
 * @param {(sql: string, params: Record<string, unknown>, columns: string[]) => Promise<Record<string, unknown>[]>} query
 * @param {Iterable<string>} pageUrls
 */
export async function sourceIcons(family, query, pageUrls, {
  maxBytes = ICON_MAX_BYTES,
  maxPages = SOURCE_ICON_MAX_PAGES,
} = {}) {
  const pageSql = SOURCE_PAGE_ICONS[family];
  if (!pageSql) return new Map();
  const pages = [...new Set(pageUrls)]
    .filter((u) => /^https?:/i.test(String(u)))
    .slice(0, maxPages);
  const best = new Map();
  const consider = (page, iconUrl, width, data) => {
    const icon = storedIcon(iconUrl, data, page, maxBytes);
    if (!icon) return;
    const rank = iconRank(width);
    const had = best.get(page);
    if (!had || rank < had.rank) best.set(page, { ...icon, rank });
  };
  for (const part of chunks(pages, SOURCE_ICON_CHUNK)) {
    const { list, params } = inList(part);
    const rows = await query(pageSql(list), params, ["page_url", "icon_url", "width", "data"]);
    for (const r of rows) consider(r.page_url, r.icon_url, r.width, r.data);
  }
  if (family === "gecko") {
    // A site's /favicon.ico is kept as a root icon, tied to no page.
    const want = new Map();
    for (const page of pages) {
      if (best.has(page)) continue;
      for (const root of rootIconUrls(page)) {
        if (!want.has(root)) want.set(root, []);
        want.get(root).push(page);
      }
    }
    for (const part of chunks([...want.keys()], SOURCE_ICON_CHUNK)) {
      const { list, params } = inList(part);
      const rows = await query(
        `SELECT icon_url, width, data FROM moz_icons WHERE root = 1 AND icon_url IN (${list})`,
        params,
        ["icon_url", "width", "data"],
      );
      for (const r of rows) {
        for (const page of want.get(r.icon_url) ?? []) {
          consider(page, r.icon_url, r.width, r.data);
        }
      }
    }
  }
  const out = new Map();
  for (const [page, { iconUrl, bytes, type }] of best) {
    out.set(page, { iconUrl, bytes, type });
  }
  return out;
}

/**
 * The count of an import's icon pass, per site (RC6, A2): one total (the
 * sites of the import, fixed when the pass starts), a site found or failed
 * once, so "done" never goes above the total. A retry asks every site that
 * is not found (failed, or never reached when the pass was stopped) and
 * puts them back to pending first. A site that gave no icon keeps why
 * (ICON_FAILURES; "error" when not said), for the autotest.
 */
export function createIconTally() {
  /** origin -> "pending" | "found" | "noIcon" | "timeout" | "error" */
  const state = new Map();
  return {
    add(origins) {
      for (const o of origins) if (!state.has(o)) state.set(o, "pending");
    },
    set(origin, ok, outcome) {
      if (!state.has(origin)) return;
      state.set(
        origin,
        ok ? "found" : ICON_FAILURES.includes(outcome) ? outcome : "error",
      );
    },
    /** The sites to ask again, set back to pending. */
    retry() {
      const out = [];
      for (const [o, s] of state) {
        if (s === "found") continue;
        state.set(o, "pending");
        out.push(o);
      }
      return out;
    },
    counts() {
      let found = 0;
      let failed = 0;
      for (const s of state.values()) {
        if (s === "found") found++;
        else if (s !== "pending") failed++;
      }
      const total = state.size;
      return { total, found, failed, done: found + failed, pending: total - found - failed };
    },
    /** origin -> "pending" | "found" | "noIcon" | "timeout" | "error", a copy. */
    states() {
      return Object.fromEntries(state);
    },
  };
}

// ---------------------------------------------------------- Arc

/** Prefix of Arc's Microsoft Store package folder under LocalAppData\Packages. */
export const ARC_PACKAGE_PREFIX = "TheBrowserCompany.Arc_";

/**
 * Candidate Windows `User Data` paths for Arc under `localAppData`: any
 * package folder matching `TheBrowserCompany.Arc_` (without hard-coding its
 * publisher hash), followed by the non-packaged `Arc/User Data` location.
 *
 * @param {string} localAppData
 * @param {string[]} [packageNames]
 * @returns {string[]}
 */
export function arcUserDataCandidates(localAppData, packageNames = []) {
  if (!localAppData) return [];
  const sep = localAppData.includes("\\") ? "\\" : "/";
  const join = (...parts) => parts.join(sep);
  const base = localAppData.replace(/[\\/]+$/, "");
  const out = [];
  const prefix = ARC_PACKAGE_PREFIX.toLowerCase();
  const matched = [...packageNames]
    .filter((n) => typeof n === "string" && n.toLowerCase().startsWith(prefix))
    .sort((a, b) => a.localeCompare(b));
  for (const name of matched) {
    out.push(join(base, "Packages", name, "LocalCache", "Local", "Arc", "User Data"));
  }
  out.push(join(base, "Arc", "User Data"));
  return out;
}

/**
 * Arc's sidebar file: `StorableSidebar.json` next to its `User Data` folder
 * (Windows and macOS), "" when there is no folder.
 *
 * @param {string} userDataDir
 * @returns {string}
 */
export function arcSidebarBeside(userDataDir) {
  if (typeof userDataDir !== "string" || !userDataDir.trim()) return "";
  const sep = userDataDir.includes("\\") ? "\\" : "/";
  const parts = userDataDir.trim().replace(/[\\/]+$/, "").split(/[\\/]/);
  if (parts.length < 2) return "";
  parts.pop();
  return [...parts, "StorableSidebar.json"].join(sep);
}

// ------------------------------------------------- Arc sidebar (StorableSidebar.json)

export const ARC_SIDEBAR_MAX_BYTES = 64 * 1024 * 1024;
export const ARC_DEFAULT_PROFILE = "Default";
const ARC_MAX_DEPTH = 12;
const ARC_MAX_ITEMS = 20000;
/** Spaces Hune makes from Arc's (its own limit, the first and five more). */
const ARC_MAX_SPACES = 6;
/** Spaces read from the file at most: a bound on a malformed file only. */
const ARC_MAX_PARSED_SPACES = 100;
export const ARC_SEEN_MAX = 2000;

/**
 * The Chromium profile an Arc space or Favorites marker belongs to.
 *
 * Firefox's ArcProfileMigrator reads `custom._0.directoryBasename` and takes
 * "Default" for anything else; that is the only layout seen (no real
 * StorableSidebar.json was available, gecko/docs/arc-import.md). Swift
 * enums with an associated value may also be encoded without the `_0`
 * wrapper, or flat, so `custom.directoryBasename` and `directoryBasename`
 * are read too. A plain string marker (`"default"` in older files) and
 * anything else stay "Default": no file seen names another profile that
 * way, and guessing would send spaces to the wrong profile.
 */
function arcProfileOf(value) {
  for (const name of [
    value?.custom?._0?.directoryBasename,
    value?.custom?.directoryBasename,
    value?.directoryBasename,
  ]) {
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return ARC_DEFAULT_PROFILE;
}

/**
 * The row the "Spaces and pinned tabs" row replaces, per browser: the same
 * tabs would otherwise come in twice. Arc's bookmarks are its sidebar
 * (Firefox's Arc migrator turns the spaces and Favorites into bookmark
 * folders); the open tabs of Zen and Vivaldi are the tabs of their spaces.
 */
export const SPACES_REPLACE = { arc: "bookmarks", zen: "tabs", vivaldi: "tabs" };

/** The kind skipped because the spaces bring it, "" when none. */
export function skippedForSpaces(sourceKey, kinds) {
  const other = Object.hasOwn(SPACES_REPLACE, sourceKey) ? SPACES_REPLACE[sourceKey] : "";
  return other && Array.isArray(kinds) && kinds.includes("spaces") &&
      kinds.includes(other)
    ? other
    : "";
}

/**
 * The row to untick when `ticked` is ticked, "" when the two rows do not
 * exclude each other (another browser, or only one of the two offered).
 */
export function rowToUntick(sourceKey, kinds, ticked) {
  const other = skippedForSpaces(sourceKey, kinds);
  if (!other) return "";
  return ticked === "spaces" ? other : ticked === other ? "spaces" : "";
}

/** Arc: with the spaces brought in as spaces, the bookmarks step is skipped. */
export function arcBookmarksSkipped(sourceKey, kinds) {
  return sourceKey === "arc" && skippedForSpaces(sourceKey, kinds) === "bookmarks";
}

// ---------------------------------------------------------------------------
// Sign-ins of a Firefox-family profile (#174): cookies of every container,
// session cookies kept by the session file, partitioned cookies, local
// storage and the grants that let an embedded site use its sign-in.

/**
 * The container of stored origin attributes (a cookie's, an origin's), and
 * its partition: { jar, partitionKey }, or null for attributes Hune never
 * holds (a private window's, first-party isolation's).
 *
 * @param {{ userContextId?: number, partitionKey?: string, privateBrowsingId?: number,
 *   firstPartyDomain?: string, geckoViewSessionContextId?: string }} oa
 */
export function storedJar(oa) {
  if (!oa || typeof oa !== "object") return null;
  if (oa.privateBrowsingId || oa.firstPartyDomain || oa.geckoViewSessionContextId) return null;
  const jar = Number(oa.userContextId ?? 0);
  if (!Number.isInteger(jar) || jar < 0) return null;
  return { jar, partitionKey: String(oa.partitionKey ?? "") };
}

/**
 * The container each site's sign-in comes from. Hune opens imported tabs
 * and spaces in the default container, so a sign-in kept in a container (a
 * Zen space's own) is brought into it. One container per site, so two
 * accounts of one site are never mixed: the default container when it holds
 * the site (a cookie that is not partitioned, or local storage), else the
 * container that used the site last. A visit without an account leaves only
 * cookies the page can read (a preference, a counter): the default container
 * then gives way to one with an HttpOnly cookie, as sign-ins are kept. A
 * site seen only as an embed (partitioned) keeps the default container.
 *
 * @param {Array<{ site: string, jar: number, partitioned?: boolean, last?: number,
 *   httpOnly?: boolean, storage?: boolean }>} entries
 * @returns {Map<string, number>}
 */
export function chooseJars(entries) {
  const seen = new Map();
  for (const e of entries) {
    if (e.partitioned) continue;
    let jars = seen.get(e.site);
    if (!jars) seen.set(e.site, jars = new Map());
    const jar = jars.get(e.jar) ?? { last: -Infinity, httpOnly: false, storage: false };
    jar.last = Math.max(jar.last, Number(e.last) || 0);
    jar.httpOnly ||= !!e.httpOnly;
    jar.storage ||= !!e.storage;
    jars.set(e.jar, jar);
  }
  const out = new Map();
  for (const [site, jars] of seen) {
    let list = [...jars];
    const own = jars.get(0);
    const signedIn = list.filter(([, j]) => j.httpOnly);
    if (own && (own.httpOnly || own.storage || !signedIn.length)) {
      out.set(site, 0);
      continue;
    }
    if (own) list = signedIn;
    list.sort(([a, x], [b, y]) => y.last - x.last || a - b);
    out.set(site, list[0][0]);
  }
  return out;
}

/** Whether an entry of `site` held in container `jar` comes in (chooseJars). */
export function jarKept(chosen, site, jar) {
  return (chosen.get(site) ?? 0) === jar;
}

/**
 * The containers holding a second account: something of a site whose
 * sign-in comes from another container (chooseJars). Each gets a space with
 * its own cookies (#332).
 *
 * @param {Array<{ site: string, jar: number, partitioned?: boolean }>} entries
 * @param {Map<string, number>} chosen
 * @returns {number[]}
 */
export function secondJars(entries, chosen) {
  const out = new Set();
  for (const e of entries) {
    if (e.jar && !e.partitioned && !jarKept(chosen, e.site, e.jar)) out.add(e.jar);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * The name of container `id` of a profile: the user's, kept in its
 * containers.json (`identities`). Firefox's own four (1 to 4: Personal,
 * Work, Banking, Shopping) have none there: `label` gives Hune's, the same.
 * "" for none.
 *
 * @param {Array<{ userContextId?: number, name?: string }>} identities
 * @param {number} id
 * @param {(id: number) => string} label
 */
export function containerName(identities, id, label) {
  const name = String(identities.find((c) => c?.userContextId === id)?.name ?? "").trim();
  return name.slice(0, 40) || (id <= 4 ? label(id) : "");
}

/** A time in milliseconds, from microseconds (PRTime) or milliseconds. */
export function toMs(t) {
  const n = Number(t) || 0;
  return n > 1e14 ? Math.floor(n / 1000) : n;
}

/**
 * The origin of a folder of storage/default: "https+++example.com+8080^…"
 * gives { origin: "https://example.com:8080", suffix: "^…" }; null for
 * anything but a web origin (files, extensions, IPv6).
 */
export function storageOrigin(name) {
  const at = name.indexOf("^");
  const base = at < 0 ? name : name.slice(0, at);
  const suffix = at < 0 ? "" : name.slice(at);
  const m = /^(https?)\+\+\+([a-z0-9.-]+)(?:\+(\d+))?$/i.exec(base);
  if (!m) return null;
  return { origin: `${m[1]}://${m[2]}${m[3] ? `:${m[3]}` : ""}`, suffix };
}

/** Raw Snappy (no framing), as local storage compresses its values. */
export function snappyUncompress(src) {
  let pos = 0;
  let length = 0;
  for (let shift = 0;; shift += 7) {
    if (pos >= src.length || shift > 28) throw new Error("bad snappy length");
    const b = src[pos++];
    length |= (b & 0x7f) << shift;
    if (!(b & 0x80)) break;
  }
  const out = new Uint8Array(length);
  let o = 0;
  while (pos < src.length) {
    const tag = src[pos++];
    let len;
    let offset;
    if ((tag & 3) === 0) {
      len = tag >> 2;
      if (len >= 60) {
        const bytes = len - 59;
        len = 0;
        for (let i = 0; i < bytes; i++) len |= src[pos++] << (8 * i);
      }
      len += 1;
      if (pos + len > src.length || o + len > length) throw new Error("bad snappy literal");
      out.set(src.subarray(pos, pos + len), o);
      pos += len;
      o += len;
      continue;
    }
    if ((tag & 3) === 1) {
      len = ((tag >> 2) & 7) + 4;
      offset = ((tag >> 5) << 8) | src[pos++];
    } else if ((tag & 3) === 2) {
      len = (tag >> 2) + 1;
      offset = src[pos] | (src[pos + 1] << 8);
      pos += 2;
    } else {
      len = (tag >> 2) + 1;
      offset = (src[pos] | (src[pos + 1] << 8) | (src[pos + 2] << 16) | (src[pos + 3] << 24)) >>> 0;
      pos += 4;
    }
    if (!offset || offset > o || o + len > length) throw new Error("bad snappy copy");
    for (let i = 0; i < len; i++, o++) out[o] = out[o - offset];
  }
  if (o !== length) throw new Error("bad snappy size");
  return out;
}

/**
 * The text of a row of local storage's data table: compressed with Snappy
 * when compression_type is 1; UTF-8 bytes (or text, in older profiles), or,
 * when conversion_type is 0, the UTF-16 code units of a text that has no
 * UTF-8 form. The bytes are wiped.
 */
export function storageValue(value, compression, conversion = 1) {
  if (typeof value === "string") return value;
  const packed = value instanceof Uint8Array ? value : Uint8Array.from(value ?? []);
  const bytes = Number(compression) === 1 ? snappyUncompress(packed) : packed;
  let text = "";
  if (Number(conversion) === 0) {
    // Not TextDecoder: it replaces the lone surrogates kept this way.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i + 1 < bytes.length; i += 2) text += String.fromCharCode(view.getUint16(i, true));
  } else {
    text = new TextDecoder().decode(bytes);
  }
  for (const b of [value, packed, bytes]) b?.fill?.(0);
  return text;
}

/** A Chromium time (microseconds since 1601) in milliseconds since 1970; 0 for none. */
export function chromiumTimeMs(us) {
  const n = Number(us) || 0;
  return n > 0 ? Math.floor(n / 1000) - 11644473600000 : 0;
}

/**
 * How a Chromium cookie is encrypted: "v10" with the user's key (DPAPI on
 * Windows), "v20" app-bound (Chrome 127 and later, only the browser opens
 * it), "other" for anything else (Linux's v11, an older DPAPI blob).
 */
export function chromiumCipher(bytes) {
  const head = String.fromCharCode(...(bytes ?? []).slice(0, 3));
  return head === "v10" ? "v10" : head === "v20" ? "v20" : "other";
}

// Chromium's cookie cipher (a constant, not a word of the interface).
const GCM = "AES-GCM";

/** The key of the "v10" cookies, from its bytes, which are wiped. */
export async function chromiumAesKey(bytes, subtle = crypto.subtle) {
  try {
    return await subtle.importKey("raw", bytes, GCM, false, ["decrypt"]);
  } finally {
    bytes.fill(0);
  }
}

/**
 * The value of a "v10" cookie; the opened bytes are wiped. From database
 * version 24 on, the value follows a SHA-256 of its host.
 */
export async function chromiumCookieValue(bytes, key, version, subtle = crypto.subtle) {
  const plain = new Uint8Array(
    await subtle.decrypt({ name: GCM, iv: bytes.subarray(3, 15) }, key, bytes.subarray(15)),
  );
  try {
    return new TextDecoder().decode(version >= 24 ? plain.subarray(32) : plain);
  } finally {
    plain.fill(0);
  }
}

/** Chromium's SameSite (-1 unspecified, 0 none, 1 lax, 2 strict) as Gecko's (unset is 256). */
export function chromiumSameSite(v) {
  const n = Number(v);
  return n === 0 || n === 1 || n === 2 ? n : 256;
}

/** Chromium's source scheme (1 http, 2 https, 0 unset) as Gecko's scheme map (bits: 1 http, 2 https). */
export function chromiumSchemeMap(v) {
  const n = Number(v);
  return n === 1 ? 1 : n === 2 ? 2 : 3;
}

/**
 * Permissions that keep a sign-in working: the user's cookie exceptions and
 * the storage access an embedded site was granted (a sign-in button, a
 * comment box of another site).
 */
export function isSigninPermission(type) {
  return type === "cookie" || /^3rdParty(Frame)?Storage\^https?:\/\//.test(type);
}


/** The kinds of data an import can bring, in the order they are listed. */
export const IMPORT_KIND_ORDER = [
  "bookmarks",
  "history",
  "tabs",
  "spaces",
  "cookies",
  "passwords",
  "formdata",
];

const CHROMIUM_CANNOT = ["cookies", "tabs"];
const CHROMIUM_NOTES = ["visits", "groups", "unnamedGroups", "lockedSignins"];
const CHROMIUM = { cannot: CHROMIUM_CANNOT, notes: CHROMIUM_NOTES };
const GECKO_NOTES = ["cookies", "defaultBookmarks", "unnamedGroups", "containers"];

/**
 * What each browser's import cannot bring, and what to say about it: what
 * the code really does (Firefox-family browsers: the files of the profile;
 * Chromium browsers: Firefox's own migrators, which read bookmarks, history,
 * passwords and form data, and Hune's readers of their cookies and session
 * files for the open tabs, pinned tabs and named tab groups; Arc: its
 * sidebar as spaces, pinned tabs and one level of folders). `notes` name
 * what is lost on the way (the note shown, pages/import.js capabilityText).
 * Every browser the importer can list has an entry (a test keeps it so).
 */
export const IMPORT_CAPABILITIES = {
  firefox: { cannot: [], notes: GECKO_NOTES },
  librewolf: { cannot: [], notes: GECKO_NOTES },
  waterfox: { cannot: [], notes: GECKO_NOTES },
  zen: { cannot: [], notes: GECKO_NOTES, topFolders: true },
  chrome: CHROMIUM,
  "chrome-beta": CHROMIUM,
  "chrome-dev": CHROMIUM,
  canary: CHROMIUM,
  chromium: CHROMIUM,
  "chromium-edge": { ...CHROMIUM, notes: [...CHROMIUM_NOTES, "edgeWorkspaces"] },
  "chromium-edge-beta": { ...CHROMIUM, notes: [...CHROMIUM_NOTES, "edgeWorkspaces"] },
  "chromium-360se": CHROMIUM,
  brave: CHROMIUM,
  vivaldi: CHROMIUM,
  opera: { ...CHROMIUM, notes: [...CHROMIUM_NOTES, "operaWorkspaces"] },
  "opera-gx": { ...CHROMIUM, notes: [...CHROMIUM_NOTES, "operaWorkspaces"] },
  safari: { cannot: CHROMIUM_CANNOT, notes: ["visits"] },
  arc: { cannot: CHROMIUM_CANNOT, notes: ["visits", "lockedSignins"], experimental: true, topFolders: true },
};

/**
 * The note shown when a browser is picked: `can` the kinds this profile
 * offers (in list order), `cannot` the kinds it never brings, `csv` when
 * the passwords come through an exported file.
 */
export function importCapabilities(key, kinds, csvPasswords) {
  const entry = Object.hasOwn(IMPORT_CAPABILITIES, key)
    ? IMPORT_CAPABILITIES[key]
    : { cannot: [] };
  const offered = Array.isArray(kinds) ? kinds : [];
  return {
    experimental: entry.experimental === true,
    notes: entry.notes ?? [],
    topFolders: entry.topFolders === true,
    can: IMPORT_KIND_ORDER.filter((k) => offered.includes(k)),
    cannot: IMPORT_KIND_ORDER.filter((k) =>
      entry.cannot.includes(k) && !offered.includes(k)
    ),
    csv: Boolean(csvPasswords) && offered.includes("passwords"),
  };
}

/**
 * What an Arc import does after the spaces step. `brought`: the tabs brought,
 * null when the sidebar holds no space for the profile, undefined when the
 * step failed. With no space the bookmarks the migrator finds come in
 * instead (`row` "skipped", the bookmarks added to `kinds`); with none
 * either, `row` is "nothing" and the row says so, never "done" with 0.
 */
export function arcSpacesOutcome(brought, profileKinds, kinds) {
  if (brought !== null) {
    return { row: brought === undefined ? "failed" : "done", kinds };
  }
  if (!(profileKinds ?? []).includes("bookmarks")) {
    return { row: "nothing", kinds };
  }
  const rest = kinds.filter((k) => k !== "spaces");
  return {
    row: "skipped",
    kinds: rest.includes("bookmarks") ? rest : [...rest, "bookmarks"],
  };
}

/**
 * One level of tab folders: Hune's folders are tab groups, which do not
 * nest, and nesting is not planned (decision on #169). A tab in a nested
 * folder goes into its top-level folder; "" for no folder.
 */
export function topFolder(path) {
  const first = Array.isArray(path) ? path[0] : path;
  return typeof first === "string" ? first.trim().slice(0, 80) : "";
}

// --------------------------------------------------- Opera bookmarks (#171)

/** The browsers that keep bookmarks in `roots.custom_root`. */
export const OPERA_KEYS = ["opera", "opera-gx"];

/**
 * Opera keeps most of its bookmarks outside the three roots Firefox's
 * Chromium migrator reads (bookmark_bar, other, synced): in
 * `roots.custom_root` of the same Bookmarks file, as `userRoot` (all
 * bookmarks), `unsorted` and `speedDial`. Returns them as
 * insertManyBookmarksWrapper takes them, in order: the first two as they
 * are, the speed dial as a folder of its own. `trash` is not read, nor the
 * browser's own pages (the migrator skips them too).
 */
export function operaBookmarks(json, folderType) {
  const root = json?.roots?.custom_root;
  const convert = (nodes) => {
    const out = [];
    for (const node of Array.isArray(nodes) ? nodes : []) {
      const title = String(node?.name ?? "");
      if (node?.type === "folder") {
        out.push({ type: folderType, title, children: convert(node.children) });
      } else if (node?.type === "url") {
        const url = String(node.url ?? "").trim();
        if (/^(chrome|edge|opera):/i.test(url) || url.length > 65536) continue;
        // One address Places cannot read fails the whole insert.
        if (URL.canParse(url)) out.push({ url, title });
      }
    }
    return out;
  };
  const dial = convert(root?.speedDial?.children);
  return [
    ...convert(root?.userRoot?.children),
    ...convert(root?.unsorted?.children),
    ...(dial.length
      ? [{ type: folderType, title: String(root.speedDial.name || "Speed Dial"), children: dial }]
      : []),
  ];
}

// ------------------------------------------------- Chromium sessions (#171)

// Chromium browsers (Chrome, Edge, Brave, Vivaldi, Opera) keep the open tabs
// in binary files, `Sessions/Session_<time>`, a list of commands replayed at
// start (format "SNSS"). Read from Chromium's public source
// (components/sessions/core: command_storage_backend.cc, session_command.cc,
// session_service_commands.cc, base_session_service_commands.cc,
// serialized_navigation_entry.cc; base/pickle.cc, base/token.cc), never from
// a real profile. `Tabs_` (recently closed tabs) and `Apps_` (app windows)
// files sit in the same folder and are never read.

export const SNSS_SIGNATURE = 0x53534e53;
/**
 * The versions Chromium reads (command_storage_backend.cc, ReadHeader): 3,
 * commands in clear with the initial state marker, and 5, each command
 * encrypted with the system's keys (OSCrypt), which Hune cannot read. 1 and
 * 2 are no longer supported by Chromium, 4 was never used in production:
 * Chromium refuses them, so does Hune ("unreadable").
 */
export const SNSS_VERSION = 3;
const SNSS_ENCRYPTED = 5;
/**
 * Chromium rewrites its session file from the current state every few
 * hundred commands: a few hundred kilobytes for hundreds of tabs. Past these
 * bounds a file is not read ("unreadable"), so memory stays bounded.
 */
export const SNSS_MAX_BYTES = 16 * 1024 * 1024;
export const SNSS_MAX_COMMANDS = 200000;
/** Session files tried, newest first: Chromium keeps two or three. */
export const SNSS_MAX_FILES = 4;
const SNSS_MARKER = 255;
const CMD = {
  setTabWindow: 0,
  setTabIndexInWindow: 2,
  navigationPrunedFromBack: 5,
  updateTabNavigation: 6,
  setSelectedNavigationIndex: 7,
  setWindowType: 9,
  navigationPrunedFromFront: 11,
  setPinnedState: 12,
  tabClosed: 16,
  windowClosed: 17,
  navigationPruned: 24,
  setTabGroup: 25,
  setTabGroupMetadata2: 27,
};
/** Vivaldi's own data on a tab or a window, JSON; no id of Chromium's. */
const VIVALDI_TAB = 1021;
const VIVALDI_WINDOW = 1022;
/** The commands read, by their id in the file; the others are skipped without being kept. */
const CMD_USED = new Map(Object.values(CMD).map((id) => [id, id]));
/**
 * Vivaldi put its own data at 21 and 22 and moved Chromium's later commands
 * up by two (its published session_service_commands.cc: "must not change or
 * we must migrate data").
 */
const VIVALDI_USED = new Map([
  ...Object.values(CMD).map((id) => [id < 21 ? id : id + 2, id]),
  [21, VIVALDI_TAB],
  [22, VIVALDI_WINDOW],
]);
/** SessionWindow::TYPE_NORMAL; pop-ups, apps and devtools are left out. */
const WINDOW_NORMAL = 0;
const SESSION_FILE = /^Session_(\d{1,24})$/;

/**
 * The session files of a `Sessions` folder, newest first (the name holds the
 * time it was made, in microseconds, past 2^53: compared as BigInt). Only
 * `Session_` files; `Tabs_` and `Apps_` are never returned. Entries are
 * names or objects with a `name`, returned as given.
 */
export function newestSessionFiles(entries) {
  const nameOf = (e) => (typeof e === "string" ? e : e?.name);
  return (Array.isArray(entries) ? entries : [])
    .map((e) => ({ e, m: SESSION_FILE.exec(String(nameOf(e) ?? "")) }))
    .filter(({ m }) => m)
    .map(({ e, m }) => ({ e, at: BigInt(m[1]) }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .map(({ e }) => e);
}

/**
 * The commands of a session file that snssTabs reads: { status, commands:
 * [{ id, body }] }; the others are skipped. `status`: "ok" (the initial
 * state marker was read), "incomplete" (no marker: Chromium does not restore
 * such a file either), "encrypted", or "unreadable" (not a session file, a
 * version not read, more than SNSS_MAX_COMMANDS commands). A file cut short
 * keeps the commands read before the cut, as Chromium does; nothing throws.
 * `vivaldi`: the file is Vivaldi's, whose command ids differ.
 */
export function readSnss(bytes, vivaldi = false) {
  const none = (status) => ({ status, commands: [] });
  // The bytes come from the page's IOUtils.read: another realm than this
  // module's, where `instanceof Uint8Array` would be false.
  const isBytes = Object.prototype.toString.call(bytes) === "[object Uint8Array]";
  if (!isBytes || bytes.length < 8) return none("unreadable");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getInt32(0, true) !== SNSS_SIGNATURE) return none("unreadable");
  const version = view.getInt32(4, true);
  if (version === SNSS_ENCRYPTED) return none("encrypted");
  if (version !== SNSS_VERSION) return none("unreadable");
  const used = vivaldi ? VIVALDI_USED : CMD_USED;
  const commands = [];
  let marker = false;
  let at = 8;
  while (at + 2 <= bytes.length) {
    const size = view.getUint16(at, true);
    // The size counts the id byte; a command without one, or cut short,
    // ends the read.
    if (size < 1 || at + 2 + size > bytes.length) break;
    const id = bytes[at + 2];
    if (id === SNSS_MARKER) marker = true;
    else if (used.has(id)) {
      if (commands.length >= SNSS_MAX_COMMANDS) return none("unreadable");
      commands.push({ id: used.get(id), body: bytes.subarray(at + 3, at + 2 + size) });
    }
    at += 2 + size;
  }
  return { status: marker ? "ok" : "incomplete", commands };
}

const align4 = (n) => (n + 3) & ~3;
const UTF8 = new TextDecoder("utf-8");
const UTF16 = new TextDecoder("utf-16le");

/** A reader of a base::Pickle (4-byte header, fields aligned on 4 bytes). */
function pickleReader(body) {
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  if (body.length < 4) throw new RangeError("pickle");
  const end = Math.min(4 + view.getUint32(0, true), body.length);
  let at = 4;
  const need = (n) => {
    if (n < 0 || at + n > end) throw new RangeError("pickle");
  };
  const r = {
    int() {
      need(4);
      const v = view.getInt32(at, true);
      at += 4;
      return v;
    },
    u64() {
      need(8);
      const v = view.getBigUint64(at, true);
      at += 8;
      return v;
    },
    string() {
      const n = r.int();
      need(n);
      const s = UTF8.decode(body.subarray(at, at + n));
      at += align4(n);
      return s;
    },
    string16() {
      const n = r.int();
      need(n * 2);
      const s = UTF16.decode(body.subarray(at, at + n * 2));
      at += align4(n * 2);
      return s;
    },
  };
  return r;
}

/** A plain struct payload: its int32 and bool fields, by byte offset. */
function structReader(body, size) {
  if (body.length < size) throw new RangeError("payload");
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  return {
    int: (at) => view.getInt32(at, true),
    u64: (at) => view.getBigUint64(at, true),
    bool: (at) => body[at] !== 0,
  };
}

const groupKey = (high, low) => `${high.toString(16)}:${low.toString(16)}`;

/**
 * A tab's history loses `count` entries from `index` (Chromium's
 * ProcessTabNavigationPathPrunedCommand): the later entries move down by
 * `count`, and the current entry follows them, or goes to the one before
 * when it was removed.
 */
function pruneNavigations(t, index, count) {
  if (t.current >= index && t.current < index + count) t.current = index - 1;
  else if (t.current >= index + count) t.current -= count;
  const navs = new Map();
  for (const [i, nav] of t.navs) {
    if (i < index) navs.set(i, nav);
    else if (i >= index + count) navs.set(i - count, nav);
  }
  t.navs = navs;
}

/**
 * The tabs a Chromium session held, in order: the normal windows still open
 * (in Chromium's order, by window id) and, in each, its tabs still open in
 * their visual order, at most `max`, web pages and files only (http, https,
 * ftp, file). Each tab: { url, title, pinned, folder }. `folder` is the name
 * of its tab group ("" for none or a group without a name); a tab in a group
 * is not pinned (Hune's folders are tab groups, which pinned tabs cannot
 * join). A command that cannot be read is skipped. Vivaldi's tabs also have
 * `workspace`, the id of theirs (null for none); their folder is their tab
 * stack, and its web panels, kept as tabs, are left out.
 */
export function snssTabs(commands, max) {
  const windows = new Map();
  const closedWindows = new Set();
  const tabs = new Map();
  const groups = new Map();
  const stacks = new Map();
  const tab = (id) => {
    if (!tabs.has(id)) {
      tabs.set(id, { id, order: tabs.size, window: null, index: 0, pinned: false, group: "", current: 0, navs: new Map() });
    }
    return tabs.get(id);
  };
  const win = (id) => {
    if (!windows.has(id)) windows.set(id, { id, type: null });
    return windows.get(id);
  };
  for (const { id, body } of Array.isArray(commands) ? commands : []) {
    try {
      switch (id) {
        case CMD.setTabWindow: {
          const s = structReader(body, 8);
          tab(s.int(4)).window = s.int(0);
          win(s.int(0));
          break;
        }
        case CMD.setTabIndexInWindow: {
          const s = structReader(body, 8);
          tab(s.int(0)).index = s.int(4);
          break;
        }
        case CMD.updateTabNavigation: {
          const p = pickleReader(body);
          const tabId = p.int();
          const index = p.int();
          const url = p.string();
          const title = p.string16();
          tab(tabId).navs.set(index, { url, title });
          break;
        }
        // The history cut after a navigation, from the entry at `index` on
        // (Chromium does not move the current entry here).
        case CMD.navigationPrunedFromBack: {
          const s = structReader(body, 8);
          const t = tab(s.int(0));
          const index = s.int(4);
          for (const i of [...t.navs.keys()]) if (i >= index) t.navs.delete(i);
          break;
        }
        // The oldest `index` entries dropped (a history past 50 entries).
        case CMD.navigationPrunedFromFront: {
          const s = structReader(body, 8);
          if (s.int(4) > 0) pruneNavigations(tab(s.int(0)), 0, s.int(4));
          break;
        }
        // { int32 tab_id; int32 index; int32 count; }
        case CMD.navigationPruned: {
          const s = structReader(body, 12);
          if (s.int(4) >= 0 && s.int(8) > 0) pruneNavigations(tab(s.int(0)), s.int(4), s.int(8));
          break;
        }
        case CMD.setSelectedNavigationIndex: {
          const s = structReader(body, 8);
          tab(s.int(0)).current = s.int(4);
          break;
        }
        case CMD.setWindowType: {
          const s = structReader(body, 8);
          win(s.int(0)).type = s.int(4);
          break;
        }
        case CMD.setPinnedState: {
          const s = structReader(body, 5);
          tab(s.int(0)).pinned = s.bool(4);
          break;
        }
        case CMD.tabClosed:
          tabs.delete(structReader(body, 4).int(0));
          break;
        case CMD.windowClosed: {
          const w = structReader(body, 4).int(0);
          windows.delete(w);
          closedWindows.add(w);
          break;
        }
        case CMD.setTabGroup: {
          // { int32 tab_id; { uint64 high; uint64 low; } group; bool has_group; }
          const s = structReader(body, 25);
          tab(s.int(0)).group = s.bool(24) ? groupKey(s.u64(8), s.u64(16)) : "";
          break;
        }
        case CMD.setTabGroupMetadata2: {
          const p = pickleReader(body);
          const key = groupKey(p.u64(), p.u64());
          groups.set(key, p.string16().trim().slice(0, 80));
          break;
        }
        case VIVALDI_TAB: {
          const p = pickleReader(body);
          tab(p.int()).vivaldi = JSON.parse(p.string() || "{}");
          break;
        }
        // Where Vivaldi kept the names of its stacks before it gave them to the tabs.
        case VIVALDI_WINDOW: {
          const p = pickleReader(body);
          p.int();
          const { groupTitles } = JSON.parse(p.string() || "{}");
          for (const [id, name] of Object.entries(groupTitles ?? {})) stacks.set(id, name);
          break;
        }
      }
    } catch (_) { /* a command that cannot be read is skipped */ }
  }
  const open = [...windows.values()]
    .filter((w) => w.type === WINDOW_NORMAL && !closedWindows.has(w.id))
    .sort((a, b) => a.id - b.id);
  const byWindow = new Map();
  for (const t of tabs.values()) {
    if (!t.navs.size || t.vivaldi?.panelId) continue;
    if (!byWindow.has(t.window)) byWindow.set(t.window, []);
    byWindow.get(t.window).push(t);
  }
  const stackName = (v) => {
    const name = v?.group ? v.fixedGroupTitle || stacks.get(v.group) : "";
    return typeof name === "string" ? name.trim().slice(0, 80) : "";
  };
  const out = [];
  for (const w of open) {
    const list = (byWindow.get(w.id) ?? []).sort((a, b) => a.index - b.index || a.order - b.order);
    for (const t of list) {
      const indexes = [...t.navs.keys()].sort((a, b) => a - b);
      const at = indexes.find((i) => i >= t.current) ?? indexes[indexes.length - 1];
      const { url, title } = t.navs.get(at);
      if (!/^(https?|ftp|file):/i.test(url)) continue;
      const folder = (t.group && groups.get(t.group)) || stackName(t.vivaldi);
      const found = { url, title: title || url, pinned: !folder && t.pinned, folder };
      out.push(t.vivaldi ? { ...found, workspace: t.vivaldi.workspaceId ?? null } : found);
      if (out.length >= max) return out;
    }
  }
  return out;
}

/**
 * The open tabs of a Chromium profile from its session files, newest first:
 * each { bytes } (a Uint8Array, null when it could not be copied or was too
 * large) or { encrypted: true } (a file of `Sessions_Encrypted`). The newest
 * file that is complete or encrypted decides, as Chromium restores it; an
 * older one would bring back tabs closed since, so a file that could not be
 * read from the disk stops there ("unreadable"). Only a file Chromium would
 * pass over too (no marker, not a session file) gives way to an older one.
 * { status, tabs }: "ok" (tabs may be empty: no web page was open),
 * "encrypted", "unreadable" or "none" (no file). `vivaldi`: see readSnss.
 */
export function chromiumSessionTabs(files, max, vivaldi = false) {
  const list = Array.isArray(files) ? files : [];
  for (const f of list.slice(0, SNSS_MAX_FILES)) {
    if (f?.encrypted) return { status: "encrypted", tabs: [] };
    if (f?.bytes == null) return { status: "unreadable", tabs: [] };
    const { status, commands } = readSnss(f?.bytes, vivaldi);
    if (status === "encrypted") return { status, tabs: [] };
    if (status === "ok") return { status, tabs: snssTabs(commands, max) };
  }
  return { status: list.length ? "unreadable" : "none", tabs: [] };
}

/**
 * Vivaldi's workspaces, in its order, from its Preferences file
 * (`vivaldi.workspaces.list`: id, name): [{ id, name }], those with a name.
 */
export function vivaldiWorkspaces(preferences) {
  const list = preferences?.vivaldi?.workspaces?.list;
  return (Array.isArray(list) ? list : [])
    .map((w) => ({ id: w?.id, name: typeof w?.name === "string" ? w.name.trim().slice(0, 40) : "" }))
    .filter((w) => w.id != null && w.name);
}

/**
 * Vivaldi's workspaces and its open tabs (chromiumSessionTabs), for the
 * "Spaces and pinned tabs" row: { spaces: [{ name }], tabs: [{ url, title,
 * space, pinned, folder }] }. A tab in no workspace has no space: it opens
 * in the current one. Hune holds six spaces, its own counted: the tabs of a
 * workspace with no place go into a folder named after it, in the current
 * space (here past six, in HuneFirstRun.tabsForRoom for the rest). A page
 * open twice at the same place comes in once (HuneFirstRun.waitingSpaceTabs).
 */
export function vivaldiSpaces(workspaces, tabs) {
  const names = [...new Set(workspaces.map((w) => w.name))];
  const kept = names.slice(0, ARC_MAX_SPACES);
  const nameOf = new Map(workspaces.map((w) => [w.id, w.name]));
  return {
    spaces: kept.map((name) => ({ name })),
    tabs: tabs.map(({ url, title, pinned, folder, workspace }) => {
      const space = nameOf.get(workspace) ?? "";
      return !space || kept.includes(space)
        ? { url, title, space, pinned, folder }
        : { url, title, space: "", pinned: false, folder: space };
    }),
  };
}

/**
 * What the open tabs row says after a Chromium import: { row, count }.
 * `row` "done" (count tabs opened), "nothing" (no web page was open),
 * "encrypted", "unreadable", or "failed" (tabs found, none opened); never
 * "done" with nothing brought.
 */
export function chromiumTabsOutcome(status, found, opened) {
  if (status === "encrypted") return { row: "encrypted", count: 0 };
  if (status !== "ok") return { row: "unreadable", count: 0 };
  if (!found) return { row: "nothing", count: 0 };
  return opened > 0 ? { row: "done", count: opened } : { row: "failed", count: 0 };
}

// ---------------------------------------------------------- which browsers first

/**
 * A browser not used for this many days is not shown at first ("Show all
 * browsers" brings it back): an old Chrome, an Edge Windows installed and
 * nobody opened. 90 days, the history the import brings by default.
 */
export const RECENT_USE_DAYS = 90;

/**
 * The importer's key of the browser behind a Windows ProgId (the https
 * handler of HKCU\...\UrlAssociations\https\UserChoice), "" when unknown.
 * Store apps have an "AppX..." ProgId: their AppUserModelID (read from the
 * ProgId's Application key) names the package.
 */
export function browserKeyOfProgId(progId, appUserModelId = "") {
  const id = String(progId ?? "").trim();
  const aumid = String(appUserModelId ?? "").trim().toLowerCase();
  if (aumid.startsWith("thebrowsercompany.arc")) return "arc";
  if (aumid.startsWith("mozilla.firefox")) return "firefox";
  const exact = {
    ChromeHTML: "chrome",
    ChromeBHTML: "chrome-beta",
    ChromeDHTML: "chrome-dev",
    ChromeSSHTM: "canary",
    ChromiumHTM: "chromium",
    MSEdgeHTM: "chromium-edge",
    MSEdgeBHTML: "chromium-edge-beta",
    BraveHTML: "brave",
    OperaStable: "opera",
    "Opera GXStable": "opera-gx",
  };
  if (Object.hasOwn(exact, id)) return exact[id];
  if (/^VivaldiHTM\b/i.test(id)) return "vivaldi";
  if (/^ChromiumHTM\b/i.test(id)) return "chromium";
  // Firefox and its family: "FirefoxURL-<hash>", "ZenURL-<hash>"...
  const gecko = /^(firefox|zen|librewolf|waterfox)(URL|HTML)\b/i.exec(id);
  if (gecko) return gecko[1].toLowerCase();
  return "";
}

/**
 * Starts a slow task without waiting for it: the caller goes on at once, a
 * failure (thrown or rejected) goes to `onError`. Returns the task's promise
 * (always fulfilled) for the checks that must wait for it.
 */
export function inBackground(task, onError) {
  return Promise.resolve().then(task).catch((e) => {
    try {
      onError?.(e);
    } catch (_) { /* the log has no say */ }
  });
}

/** True when a profile of the source carries a date (0 included). */
export function usedKnown(source) {
  return (source?.profiles ?? []).some((p) => Number.isFinite(p?.used));
}

/** When a source was last used: its most recent profile (ms, 0 unknown). */
export function sourceUsed(source) {
  let used = 0;
  for (const p of source?.profiles ?? []) {
    if (Number.isFinite(p?.used) && p.used > used) used = p.used;
  }
  return used;
}

/**
 * The browsers in the order to offer them: the system's default browser
 * first, then the most recently used. `shown` holds the default and those
 * used within `days`, or whose date cannot be known (no data path: Safari,
 * Chrome Beta...); `hidden` the others (a date of 0 counts as not
 * recent). When nothing would be shown, everything is: the list is never
 * empty while a browser was found. Profiles are sorted the same way.
 */
export function rankSources(
  sources,
  { defaultKey = "", now = Date.now(), days = RECENT_USE_DAYS } = {},
) {
  const since = now - days * 864e5;
  const sorted = (sources ?? []).map((s, i) => ({
    source: {
      ...s,
      profiles: [...(s.profiles ?? [])].sort((a, b) => (b.used ?? 0) - (a.used ?? 0)),
      isDefault: Boolean(defaultKey) && s.key === defaultKey,
    },
    used: sourceUsed(s),
    i,
  })).sort((a, b) =>
    Number(b.source.isDefault) - Number(a.source.isDefault) ||
    b.used - a.used ||
    a.i - b.i
  );
  const shown = [];
  const hidden = [];
  for (const { source, used } of sorted) {
    (source.isDefault || used > since || !usedKnown(source) ? shown : hidden).push(source);
  }
  if (!shown.length) return { shown: hidden, hidden: [] };
  return { shown, hidden };
}

/** Unambiguous key of a mapped Arc tab, for the seen list. */
export function arcTabKey(tab) {
  return JSON.stringify([tab.space, tab.folder ?? [], tab.url]);
}

/** A new random salt for the digests of one profile: 128 bits, as hex. */
export function newArcSalt() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * What is kept in the profile about a tab already brought: the first 128
 * bits of the SHA-256 of the profile's salt and the tab's key, as hex. The
 * addresses and names of the sites the user had open in Arc never sit in
 * prefs.js in clear text, and the salt (a pref of its own, never logged)
 * keeps a table of digests worked out in advance from matching. Someone who
 * holds the whole profile can still test an address they guess.
 */
export async function arcKeyDigest(key, salt = "") {
  const bytes = new TextEncoder().encode(salt ? `${salt}
${key}` : String(key));
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", bytes),
  );
  return Array.from(digest.slice(0, 16))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Swift dictionaries come as a flat [k0, v0, k1, v1, ...] list. */
function arcPairs(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (let i = 0; i + 1 < list.length; i += 2) out.push([list[i], list[i + 1]]);
  return out;
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Items or spaces as [id, value]: alternating pairs, or plain objects with an id. */
function arcEntries(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (typeof v === "string" && isObject(list[i + 1])) {
      out.push([v, list[i + 1]]);
      i++;
    } else if (isObject(v)) {
      out.push([v.id, v]);
    }
  }
  return out;
}

function arcTabOf(item) {
  const tab = item?.data?.tab;
  if (!isObject(tab)) return null;
  const url = String(tab.savedURL ?? "").trim();
  if (!/^https?:\/\//i.test(url)) return null;
  const title = String(tab.savedTitle || item.title || "").trim().slice(0, 200);
  return { url, title };
}

/** The first colour found in a space's customInfo, "#rrggbb", or null. */
function arcSpaceColor(info, depth = 0) {
  if (depth > 6 || info === null || typeof info !== "object") return null;
  if (typeof info === "string") {
    return /^#[0-9a-f]{6}$/i.test(info) ? info.toLowerCase() : null;
  }
  if (!Array.isArray(info)) {
    const { red, green, blue } = info;
    if ([red, green, blue].every((c) => typeof c === "number" && c >= 0 && c <= 1)) {
      const hex = (c) => Math.round(c * 255).toString(16).padStart(2, "0");
      return `#${hex(red)}${hex(green)}${hex(blue)}`;
    }
  }
  for (const v of Array.isArray(info) ? info : Object.values(info)) {
    const found = arcSpaceColor(v, depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * Spaces, pinned tabs, folders and Favorites out of Arc's StorableSidebar.json
 * (already parsed). Defensive by design: an item of a kind not known, a tab
 * without an http(s) address, a broken or cyclic link is skipped, and
 * anything that is not the expected shape gives an empty result. Never throws.
 *
 * @param {unknown} json
 * @param {string} [profile] only this Arc profile's spaces and Favorites
 * @returns {{
 *   spaces: { name: string, profile: string, color: string | null, items: ArcNode[] }[],
 *   favorites: { url: string, title: string, profile: string }[],
 * }}
 * where ArcNode is { url, title } for a tab or { folder: string, items: ArcNode[] }.
 */
export function parseArcSidebar(json, profile = "") {
  const empty = { spaces: [], favorites: [] };
  const wanted = typeof profile === "string" ? profile : "";
  try {
    const containers = arcPairs(json?.sidebar?.containers);
    // The container with the spaces and the most items (community parsers
    // pick it the same way); the "global" marker is not relied on.
    let global = null;
    for (const c of [...containers.flat(), ...(json?.sidebar?.containers ?? [])]) {
      if (isObject(c) && Array.isArray(c.spaces) && Array.isArray(c.items) &&
        c.items.length > (global?.items.length ?? -1)) global = c;
    }
    if (!global) return empty;

    const items = new Map();
    for (const [id, item] of arcEntries(global.items).slice(0, ARC_MAX_ITEMS)) {
      if (typeof id === "string" && isObject(item)) items.set(id, item);
    }
    const children = new Map();
    for (const [id, item] of items) {
      if (typeof item.parentID === "string") {
        if (!children.has(item.parentID)) children.set(item.parentID, []);
        children.get(item.parentID).push(id);
      }
    }

    const walk = (rootId) => {
      const seen = new Set();
      const visit = (id, depth) => {
        if (depth > ARC_MAX_DEPTH || seen.has(id)) return [];
        seen.add(id);
        const item = items.get(id);
        if (!item) return [];
        let ids = Array.isArray(item.childrenIds)
          ? item.childrenIds.filter((c) => typeof c === "string")
          : [];
        if (!ids.length) ids = children.get(id) ?? [];
        const out = [];
        for (const childId of ids) {
          const child = items.get(childId);
          if (!child || seen.has(childId)) continue;
          const tab = arcTabOf(child);
          if (tab) {
            seen.add(childId);
            out.push(tab);
          } else if (isObject(child.data?.splitView)) {
            out.push(...visit(childId, depth + 1));
          } else if (isObject(child.data?.list) || String(child.title ?? "").trim()) {
            const inner = visit(childId, depth + 1);
            if (inner.length) {
              out.push({
                folder: String(child.title ?? "").trim().slice(0, 80),
                items: inner,
              });
            }
          }
        }
        return out;
      };
      return visit(rootId, 0);
    };

    const favorites = [];
    for (const [marker, id] of arcPairs(global.topAppsContainerIDs)) {
      if (typeof id !== "string") continue;
      const spaceProfile = arcProfileOf(marker);
      if (wanted && spaceProfile !== wanted) continue;
      const flat = (nodes) => nodes.flatMap((n) => n.url ? [n] : flat(n.items));
      favorites.push(...flat(walk(id)).map((f) => ({ ...f, profile: spaceProfile })));
    }

    const spaces = [];
    for (const [, space] of arcEntries(global.spaces)) {
      if (!isObject(space) || spaces.length >= ARC_MAX_PARSED_SPACES) continue;
      const spaceProfile = arcProfileOf(space.profile);
      if (wanted && spaceProfile !== wanted) continue;
      const name = String(space.title ?? "").trim().slice(0, 40);
      // newContainerIDs: [{ pinned: ... }, id, { unpinned: ... }, id]; older
      // files: ["pinned", id, "unpinned", id] in containerIDs.
      const ids = [space.newContainerIDs, space.containerIDs].find(Array.isArray) ?? [];
      const at = ids.findIndex((m) => m === "pinned" || (isObject(m) && "pinned" in m));
      const pinnedId = at >= 0 && typeof ids[at + 1] === "string" ? ids[at + 1] : null;
      if (!name && !pinnedId) continue;
      spaces.push({
        name,
        profile: spaceProfile,
        color: arcSpaceColor(space.customInfo),
        items: pinnedId ? walk(pinnedId) : [],
      });
    }
    return { spaces, favorites };
  } catch (_) {
    return empty;
  }
}

/**
 * Hune's side of the mapping: space specs (name, colour), pinned tabs with
 * their space and folder path (Favorites go to the first space, ahead of its
 * own), and the folders to make. Spaces without a name are dropped, and the
 * Favorites with them when no space is left. Hune makes six spaces: the tabs
 * of a seventh and later space go into a folder named after it in the first
 * space (as Zen's, HuneFirstRun.spacesFromSessions), never dropped.
 *
 * @param {{ spaces?: any[], favorites?: any[] }} parsed
 * @param {string} [profile] only this Arc profile's spaces and Favorites
 * @returns {{
 *   spaces: { name: string, color?: string }[],
 *   tabs: { url: string, title: string, space: string, folder: string[] }[],
 * }}
 */
export function mapArcSidebar(parsed, profile = "") {
  const wanted = typeof profile === "string" ? profile : "";
  const sameProfile = (p) =>
    !wanted || (p ?? ARC_DEFAULT_PROFILE) === wanted;
  const spaces = [];
  const tabs = [];
  const seen = new Set();
  const tabKeys = new Set();
  const named = (parsed?.spaces ?? []).filter((s) =>
    s?.name && sameProfile(s.profile)
  );
  for (const s of named) {
    if (spaces.length >= ARC_MAX_SPACES || seen.has(s.name)) continue;
    seen.add(s.name);
    spaces.push(s.color ? { name: s.name, color: s.color } : { name: s.name });
  }
  const push = (url, title, space, folder) => {
    const tab = { url, title, space, folder };
    const key = arcTabKey(tab);
    if (tabKeys.has(key)) return;
    tabKeys.add(key);
    tabs.push(tab);
  };
  if (spaces.length) {
    for (const f of parsed?.favorites ?? []) {
      if (sameProfile(f?.profile)) push(f.url, f.title, spaces[0].name, []);
    }
  }
  const place = (nodes, space, folder) => {
    for (const n of nodes) {
      if (n.url) push(n.url, n.title, space, folder);
      else place(n.items, space, n.folder ? [...folder, n.folder] : folder);
    }
  };
  for (const s of named) {
    if (spaces.some((x) => x.name === s.name)) place(s.items, s.name, []);
    else if (spaces.length) place(s.items, spaces[0].name, [s.name]);
  }
  return { spaces, tabs };
}

/** Adds seen keys to the list, newest last, deduplicated, at most ARC_SEEN_MAX. */
export function mergeArcSeen(seen, keys) {
  const known = new Set(
    Array.isArray(seen) ? seen.filter((k) => typeof k === "string") : [],
  );
  const out = [...known];
  for (const key of Array.isArray(keys) ? keys : []) {
    if (typeof key !== "string" || known.has(key)) continue;
    known.add(key);
    out.push(key);
  }
  return out.slice(-ARC_SEEN_MAX);
}

/**
 * The mapped Arc tabs an earlier import did not bring (`seen`: the digests
 * it kept), the digests to keep now, and the digest of each fresh tab in
 * the same order, newest last, at most ARC_SEEN_MAX. A tab given a `key`
 * (its digest, see arcKeyDigest) is compared on it; without one the key is
 * the plain one.
 */
export function unseenArcTabs(tabs, seen) {
  const known = new Set(
    Array.isArray(seen) ? seen.filter((k) => typeof k === "string") : [],
  );
  const fresh = [];
  const freshKeys = [];
  const keys = [...known];
  for (const tab of tabs) {
    const key = typeof tab.key === "string" && tab.key
      ? tab.key
      : arcTabKey(tab);
    if (known.has(key)) continue;
    known.add(key);
    keys.push(key);
    fresh.push(tab);
    freshKeys.push(key);
  }
  return { fresh, freshKeys, keys: keys.slice(-ARC_SEEN_MAX) };
}

/**
 * What an Arc import opens, from the sidebar file's JSON: this profile's
 * spaces and the tabs not brought by an earlier import (`seenText`: the
 * JSON list of digests kept so far). Each tab: { url, title, space,
 * pinned, folder (top level), key (its digest, kept once it is opened) }.
 * Tabs inside a folder are not pinned (a folder is a tab group).
 */
export async function arcImportPlan(json, profile, seenText = "[]", salt = "") {
  const parsed = parseArcSidebar(json, profile);
  const { spaces, tabs } = mapArcSidebar(parsed, profile);
  if (!spaces.length) return { spaces: [], tabs: [] };
  let seen = [];
  try {
    seen = JSON.parse(seenText);
  } catch (_) { /* nothing kept yet */ }
  const keyed = [];
  for (const tab of tabs) keyed.push({ ...tab, key: await arcKeyDigest(arcTabKey(tab), salt) });
  const { fresh, freshKeys } = unseenArcTabs(keyed, seen);
  return {
    spaces,
    tabs: fresh.map((t, i) => ({
      url: t.url,
      title: t.title,
      space: t.space,
      pinned: !t.folder.length,
      folder: topFolder(t.folder),
      key: freshKeys[i],
    })),
  };
}

/**
 * Links the "Spaces and pinned tabs" row to the row it replaces
 * (skippedForSpaces) in an import list: the spaces start ticked and the
 * other unticked, and ticking one unticks the other. `rows` maps a kind to
 * its checkbox ({ checked, addEventListener }); `onChange` runs after a
 * change. Returns whether the rows were linked.
 */
export function linkSpacesRows(sourceKey, kinds, rows, onChange) {
  const replaced = skippedForSpaces(sourceKey, kinds);
  const spaces = rows?.spaces;
  const other = replaced ? rows?.[replaced] : null;
  if (!spaces || !other) return false;
  spaces.checked = true;
  other.checked = false;
  for (const [kind, box] of [["spaces", spaces], [replaced, other]]) {
    box.addEventListener("change", () => {
      const untick = rowToUntick(sourceKey, kinds, kind);
      if (box.checked && untick) rows[untick].checked = false;
      onChange?.();
    });
  }
  return true;
}


/**
 * Whether a Chromium-family browser's passwords come through an exported
 * file. On Windows always: Chrome and Edge 127+ lock them with app-bound
 * encryption, so the migrator imports none and still reports success, and the
 * other browsers of the family are no safer. Elsewhere, as the migrator says.
 */
export function chromiumPasswordsViaCsv(os, migratorSaysManual) {
  return os === "WINNT" || Boolean(migratorSaysManual);
}

function parseCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const csvField = (v) =>
  /[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;

/**
 * A passwords file in the form LoginCSVImport reads: no byte-order mark,
 * commas between fields (French-locale exporters and spreadsheets write
 * semicolons), and no row without a password (a site marked "never save" is
 * not a password). Returns { text, rows, changed }; `rows` counts the
 * entries kept. The file's content is never logged.
 */
export function normalizePasswordCsv(input) {
  const original = String(input ?? "");
  const text = original.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const outside = firstLine.replace(/"[^"]*"/g, "");
  const semi = (outside.match(/;/g) ?? []).length;
  const comma = (outside.match(/,/g) ?? []).length;
  const tab = (outside.match(/\t/g) ?? []).length;
  const delimiter = tab > comma && tab > semi ? "\t" : semi > comma ? ";" : ",";
  const table = parseCsv(text, delimiter).filter((r) => r.some((v) => v !== ""));
  if (!table.length) return { text: original, rows: 0, changed: false };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const pw = header.indexOf("password");
  const body = pw < 0
    ? table.slice(1)
    : table.slice(1).filter((r) => (r[pw] ?? "") !== "");
  const out = [table[0], ...body].map((r) => r.map(csvField).join(","))
    .join("\r\n") + "\r\n";
  return { text: out, rows: body.length, changed: out !== original };
}
