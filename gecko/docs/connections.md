# Outgoing connections of Hune (Gecko)

Every connection Hune makes **on its own** (not when the user visits a
site), measured with `hune/netlog.ts`: a packaged build started on an empty
profile and left idle for 120 s, hosts taken from Gecko's own network log
(`MOZ_LOG=nsHttp:3,nsHostResolver:3`). Last full idle run: 2026-12-02, Linux
package `0.1.0-gecko.1`, Firefox 161 runtime (one host was seen again on
2026-12-04, below). It has not been rerun since: the rows added later (the
update request with the release key, the optional packs, the favicon pass)
are written from the code, not from a measurement. Raw result:
`_dist/hune-netlog/hosts.json` (not committed; rerun the script).

| Host | What triggers it | Why it stays | How to turn it off |
| --- | --- | --- | --- |
| `firefox.settings.services.mozilla.com` | Remote Settings sync at start and every 24 h | Security data: certificate revocation (CRLite), add-on and plugin blocklists, intermediate certificates, Safe-content lists, search engine configuration. LibreWolf keeps it for the same reason. | Not recommended. `services.settings.server` = `""` in hune://config. |
| `push.services.mozilla.com` | WebSocket to Mozilla's push server at start | Web push notifications (messaging and mail sites). No content is sent until a site subscribes. | `dom.push.connection.enabled` = `false` (settings: Privacy). |
| `aus5.mozilla.org` | Media plugin (GMP) update check, once a day | Lists the OpenH264 codec (below). Widevine is listed by the server but **not downloaded**: DRM is off and the Chromium update path is off (`media.gmp-widevinecdm.allow-chromium-update` = `false`). | `media.gmp-manager.updateEnabled` = `false` (also stops OpenH264). |
| `ciscobinary.openh264.org` | Download of the OpenH264 codec (Cisco), once | H.264 in WebRTC calls (Meet, Teams, Jitsi). Cisco pays the patent licence for this binary. | `media.gmp-gmpopenh264.enabled` = `false`. |
| `addons.mozilla.org`, `versioncheck.addons.mozilla.org`, `versioncheck-bg.addons.mozilla.org` | Add-on update checks, once a day | Security fixes of installed add-ons. | `extensions.update.enabled` = `false`. |
| `github.com` (`/hune-browser/hune/releases/latest/download/hune-release.json`), then GitHub's download host (`release-assets.githubusercontent.com` today) | Only when `hune.update.baseUrl` is emptied (the row below is the default). Hune's update check: **one request at each launch**, once the first window is up and the browser idle (`hune/chrome/modules/HuneUpdate.sys.mjs`). Only in a build that carries a release key: the key is in `hune/release-public-key.txt` since 2026-12-06, so release builds make this request; a build made while it read `NONE-YET` makes none. When the signed manifest names a newer version, a second request downloads that release's Windows zip (about 175 MB) into the profile. | Security fixes reach users. Sent: the address and Firefox's user agent; no cookie, no identifier, nothing about the profile. The manifest's Ed25519 signature and the zip's SHA-256 are checked before anything is shown or installed (`docs/releases.md`). | `hune.update.enabled` = `false` in hune://config (the request is then made only when "Check" is clicked, or at launch while an update already accepted there waits to be installed, and downloads only after "Download and update"). Address: `hune.update.manifest`. |
| The update server named by `hune.update.baseUrl` (`https://dl.hunebrowser.app/updates/`) | The default (instead of the GitHub row above), in a build that carries a release key: the same request at each launch for `<base>/hune-release.json`. When it names a newer version: `<base>/Hune-<version>-windows-x86_64-files.json.gz` (the per-file list, about 700 KB), then one request per changed file, `<base>/files/<sha256>.gz` (4 at a time; a release that changes one file makes one such request), or the zip when most files changed. | Same as above, smaller downloads. Sent: the addresses (they name a version and file hashes, nothing about the user) and the user agent; no cookie. Every file is checked against the signed manifest before it is installed (`docs/releases.md`, "Updates that download only changed files"). | Empty the pref (back to GitHub, full zip), or `hune.update.enabled` = `false` (only "Check" then asks, and a launch while an update already accepted there waits, and downloads only after "Download and update"). |
| `easylist.to`, `ublockorigin.github.io`, and `filters.adtidy.org` (AdGuard) when French is read | The lists of Hune's blocker (`hune/chrome/modules/HuneBlocker.worker.mjs`, `docs/blocker.md`): seven files, about 2 MB compressed, and one more (0.2 MB) from `filters.adtidy.org` only when Hune is in French or French is among the languages websites are asked for, once the welcome tour's step about the blocker was seen or the tour closed (after an update from 1.0.4 or before: once the browser is idle); then each list again, whole, after 4 days (the two that fix broken sites: 1 day, the French one: 5). The hosts see an address, a time, Hune's user agent and the languages asked for (`Accept-Language`): no cookie, no referrer, no version mark (ETag) sent back, nothing about the sites visited. The file asked for tells `filters.adtidy.org` that French is read. A redirect to another host is refused. | Without lists nothing is blocked. | Settings > Privacy & security > "Block ads and trackers", or `hune.blocker.enabled` = `false`. |
| The sites of the user's **bookmarks** that have no icon yet | The background icon pass (`hune/chrome/modules/HuneFavicons.sys.mjs`, `autoFetch`): a minute after a window opens, at most once a day, at most 200 sites a day, sites that did not answer asked again only after a growing wait. **Bookmarks only**: the sites known only from the history are never asked unprompted. **https only**: the http form of a site is never tried, a redirect to http is refused, and HTTPS-Only mode applies (no exemption). Per site: its home page (to read its `<link rel="icon">`), then the icon files it names, `/favicon.ico` or `/apple-touch-icon.png`, then the same on the `www` form of the host. Never this machine, a private address or a `.local` name. | Imported bookmarks show their icons without the user visiting each site. Sent: the address of the site's home page and icons, from the user's IP address, with Firefox's user agent; no cookie, no referrer. The icon is kept in Places. | `hune.favicons.auto` = `false` in hune://config. |
| `dl.hunebrowser.app` (`/packs/<sha256>.dll`, `hune.packs.baseUrl`) | **Only in a light build** (`hune/package.ts --packs`; builds are full by default, so none so far). Per-user install: at the first launch, once the first window is up and the browser idle, one request per optional pack file the install folder lacks (WebGPU's shader compiler, about 24 MB; the two local AI libraries, about 15 MB), in the background (`hune/chrome/modules/HunePacks.sys.mjs`); a failure is tried again at the next launch. **Install for all users** (Program Files, which Hune cannot write): the **setup** makes the same requests while it installs (`hune/installer/hune.iss`, `InstallPacks`), and Hune itself asks for nothing; a failure is a line in the setup log, tried again by the next upgrade. Once the files are there, **no request**. | Keeps the installer small while WebGPU and local AI stay available. Sent: the address (it names the file's SHA-256, the same for every user of the build) and the user agent; no cookie, no referrer, nothing about the user or the profile. Each file is checked against the SHA-256 written into the build before it is renamed into place (`docs/light.md`, "Optional packs"). | `hune.packs.baseUrl` = `""` in hune://config: nothing is fetched (WebGPU and local AI then stay unavailable in a light build). Setup for all users: run it with `/PACKSURL=` (empty) to fetch nothing. |

## Only when the user asks

| Host | What triggers it | What is sent |
| --- | --- | --- |
| `report.hunebrowser.app` (`/report`, then `/image/<id>`) | Only when the user presses **Send** on the Report a problem page (`hune://feedback`, issue #24). A Cloudflare Worker queues the report; the `Hune: reports` GitHub Actions workflow opens it as a public GitHub issue with the `hune-reports` GitHub App, so the user needs no GitHub account. The screenshot is served from the Worker to GitHub when the issue renders: it is public while the issue is public, deleted from the Worker after 30 days, and copies cached by GitHub (its image proxy) or others may remain. | The title, category, description, optional screenshot and optional contact; when "Send my information" is ticked (default): Hune version, system version/build/architecture, date, CPU count, GPU adapter description, screen size and scale, active add-ons. The Worker keeps the report until the workflow opens and acknowledges the issue; to cap abuse (5 reports per address per day) it keeps, for 2 days, a counter under a salted SHA-256 hash of the sender's IP address, never the address itself; nothing is sent at startup or in the background. |
| `firefox-settings-attachments.cdn.mozilla.net` | The first translation of a page into a language pair (site panel, Translate) | The translation engine and the model for that pair are downloaded once and kept in the profile. The page text is translated on the device and never leaves it. |
| `services.addons.mozilla.org`, `addons.mozilla.org` | Firefox's settings > Language > "Search for more languages" | The list of Mozilla's language packs, then the one picked. The 12 built-in languages need nothing: they ship in the package (`hune/langpacks.ts`). |
| `addons.mozilla.org`, then its download host (`addons.cdn.mozilla.net` today) | uBlock Origin: the welcome tour ends with "Add uBlock Origin" ticked (the default; Skip keeps it), or Settings > Privacy & security > "Block ads (uBlock Origin)" is turned on (`hune/chrome/modules/HuneAdblock.sys.mjs`). Before 2026-12-04 a policy installed it at every first start. | The request for the add-on's latest version and its file, checked against Mozilla's signature by Firefox's add-on manager. Nothing when the box is unticked: strict tracking protection still blocks trackers. Profiles that already had it keep it. |
| The sites of the imported bookmarks and history that have no icon yet | The import's "Icons" step (after an import), or "Fetch icons" on the bookmarks or history page (`hune/chrome/modules/HuneImportIcons.sys.mjs`, `HuneFavicons.sys.mjs`, `HuneIconFinder.sys.mjs`) | The same requests as the background pass above, for every listed site, history included, a few at a time; the user can stop them. Unlike the background pass, a site that does not answer over https is also asked over http, and these requests are exempt from HTTPS-Only (no cookie is sent), so sites that answer over http only get an icon. |
| uBlock Origin's filter list hosts (`ublockorigin.github.io`, `cdn.jsdelivr.net`, `ublockorigin.pages.dev`, …) | Only with uBlock Origin installed: it updates its lists by itself | The lists' addresses; uBlock Origin's settings choose them. |
| None | New tab wallpaper (Settings > Wallpaper) | Hune's three desert pictures (day, night, night with the orange horizon) ship with Hune (`hune/chrome/pages/backgrounds/desert-*.webp`, re-encoded from `design/brand/hero-*.jpg`); colours and gradients are CSS; a picture the user chooses is copied into the profile. No image service is contacted. The photo collection is below. |

## Removed

What the stock Floorp/Firefox runtime contacted in the first run and Hune
no longer does (`JOURNAL.md`, 21:28–21:40):

| Host | What it was | Fix |
| --- | --- | --- |
| `services.addons.mozilla.org` (`/api/v4/addons/language-tools/`), then the language pack from `addons.mozilla.org` | Floorp's i18n module downloaded and installed the language pack of the system's language at every first start (seen on a French Windows: `langpack-fr@firefox.mozilla.org` installed) | Hune ships 12 languages in the package (`hune/langpacks.ts`, sha256-pinned from archive.mozilla.org at build time); the download at startup is removed from `I18n-Utils.sys.mts` (2026-12-03) |
| `services.addons.mozilla.org` (`/api/v4/addons/search/?guid=...`) | Add-on metadata cache, in the first minutes then once a day: names, icons and ratings of the installed add-ons and built-in themes, for the add-ons page; sent the ids of the installed add-ons and the language (seen 2026-12-04, `hune/netlog.ts`, Linux package) | `extensions.getAddons.cache.enabled` = `false` in `hune/prefs/hune.js` (2026-12-04): the add-ons page shows the descriptions the add-ons carry |
| `www.google.com` (`/s2/favicons`) | Floorp's sidebar and new tab fetched favicons from Google's favicon service | `page-icon:` (local favicon cache) in `panel-sidebar/utils/favicon-getter.ts` and `pages-newtab/.../TopSiteTile.tsx` |
| `translate.google.com`, `docs.floorp.app` | Default web panels of Floorp's sidebar | Removed from `panel-sidebar/utils/default-prerf.ts` |
| `update.googleapis.com`, `edgedl.me.gvt1.com`, `csp.withgoogle.com` | Widevine CDM download from Google through the Chromium updater | `media.gmp-widevinecdm.allow-chromium-update` = `false`, DRM off |
| `blog.floorp.app` | Floorp release notes tab | `RELEASE_NOTES_URL` emptied in `NoranekoStartup.sys.mts`, `hune.releaseNotes.mode` = `disabled` |
| `updates.floorp.app` | Floorp experiments and remote notifications | `DEFAULT_EXPERIMENTS_URL` emptied in `experiments/Experiments.sys.mts`; `hune.notifications.enabled` = `false` |
| `www.startpage.com`, `search.brave.com`, `www.qwant.com`, `www.ecosia.org` (`/favicon.ico`) | Icons of the search engines added by policy | Icons embedded as `data:` monograms in `policies.json` |
| Telemetry, studies, Normandy, Pocket, sponsored tiles, captive portal, connectivity checks, Safe Browsing (Google), geolocation (Google), region lookup, DNS and link prefetch | Firefox defaults | `hune/prefs/hune.js` and `policies.json` |

## Off by default, on when the user asks

- **Photo collection pack: off until a pack URL is set.** The new tab's
  photo collection (Settings > Wallpaper) reads a pack of photos kept in
  the profile (`hune-wallpapers/`: `photos.json` and the pictures it
  lists). `hune.wallpaper.packUrl` is **empty by default**: Hune then makes
  no request for it, ever, and the collection stays greyed out while the
  pack is empty. Once an `https` address of a `photos.json` is set (the
  pictures are fetched from the same folder), Hune checks it when the
  first new tab page or Settings of a session opens, at most once a week
  (`hune.wallpaper.packChecked`; a failed attempt counts, it is not
  retried at each launch), in the background. The only host contacted is
  that one: a plain GET with no cookie and no referrer, nothing about the
  user or the browser beyond the request itself. A failure is logged and
  shown in Settings > Wallpaper; the previous pack stays as it was. The
  photo shown is picked locally, once per launch, so the new tab never
  waits on the network. To turn it off again: empty the pref. Logic and
  tests: `hune/chrome/modules/HuneWallpaper.sys.mjs`,
  `hune/wallpaper_test.ts` (an empty address makes no request).
- **Weather on the new tab page:** off. When the user turns it on and
  types a city, the page asks `geocoding-api.open-meteo.com` for the
  city's position once, then `api.open-meteo.com` for the weather at most
  every 30 minutes, and only while a new tab page is open. Only the city
  name, then its coordinates, are sent; no key, no cookie.
- **DRM (Widevine):** `media.eme.enabled` = `false`. When switched on in
  settings, Firefox downloads Google's Widevine module; Hune itself requests
  no licence.
- **DNS over HTTPS:** off (`network.trr.mode` = `5`); the provider is a user
  choice in settings.
- **Search suggestions:** off; turning them on sends what is typed in the
  address bar to the search engine.
- **Safe Browsing:** off (it is Google's service). Malware and phishing
  protection then relies on uBlock Origin's lists (when it is installed) and
  the certificate checks above.
