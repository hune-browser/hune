// Hune default preferences.
//
// Appended at the end of browser/defaults/preferences/hune.js (the
// runtime's firefox.js, renamed) by hune/apply.ts, so these values win over
// Firefox's and Floorp's defaults. The redesign's area files (topbar.js,
// sidebar.js, pages.js, firstrun.js, space-theme.js) follow it, in the
// order of PREF_FILES in hune/apply.ts.
// They are defaults, not locks: the user can change any of them in settings
// or hune://config.
//
// Reference for the privacy section: LibreWolf's settings
// (https://codeberg.org/librewolf/settings, librewolf.cfg), checked against
// Firefox 161's own pref names. Every remaining outgoing connection is listed
// in gecko/docs/connections.md.

// ---------------------------------------------------------------------------
// Identity: no Floorp or Mozilla start pages, no release notes
// ---------------------------------------------------------------------------
pref("browser.startup.homepage", "about:home");
pref("startup.homepage_welcome_url", "");
pref("startup.homepage_welcome_url.additional", "");
pref("startup.homepage_override_url", "");
pref("browser.startup.homepage_override.mstone", "ignore");
pref("hune.startup.homepage_override_url.ja", "");
pref("app.releaseNotesURL", "");
pref("app.releaseNotesURL.aboutDialog", "");
pref("app.update.url.manual", "");
pref("app.update.url.details", "");
pref("app.feedback.baseURL", "");
pref("app.support.baseURL", "https://support.mozilla.org/kb/");
pref("hune.releaseNotes.mode", "disabled");
pref("hune.releaseNotes.choiceConfirmed", true);
pref("hune.notifications.enabled", false);
pref("hune.experiments.participationPolicy", "never");
pref("browser.aboutwelcome.enabled", false);
pref("trailhead.firstrun.didSeeAboutWelcome", true);

// ---------------------------------------------------------------------------
// Updates: Firefox's updater is off (it would offer Floorp, and Hune removes
// updater.exe). Hune's own updater (hune/chrome/modules/HuneUpdate.sys.mjs,
// docs/releases.md) reads the signed manifest of the latest GitHub release
// once per launch, only in a build that carries a release key.
// ---------------------------------------------------------------------------
pref("app.update.enabled", false);
pref("app.update.auto", false);
pref("app.update.checkInstallTime", false);
pref("app.update.service.enabled", false);
pref("app.update.background.scheduling.enabled", false);
pref("app.update.staging.enabled", false);
pref("hune.update.enabled", true);
// false: Hune says a new version is out and downloads it only after the
// user says yes (a large download, metered connections; #132). true: it
// downloads in the background as soon as it finds one.
pref("hune.update.auto", false);
// Set by Hune: the version the user said yes to ("Download and update"). The
// files already staged are checked again at the next launch (and the
// missing ones fetched) without asking a second time, even with automatic
// updates off; another version asks and clears it.
pref("hune.update.accepted", "");
pref("hune.update.manifest", "https://github.com/hune-browser/hune/releases/latest/download/hune-release.json");
// Update server (https, ends with /): when set, the manifest, the zip and
// the per-file set (files/<sha256>.gz) are read from it instead, and only
// changed files are downloaded. Empty: the GitHub release, full zip.
// Cloudflare R2 bucket behind dl.hunebrowser.app (docs/releases.md).
pref("hune.update.baseUrl", "https://dl.hunebrowser.app/updates/");
// Opened instead of an automatic update when the install folder cannot be
// replaced (an install for all users): the user downloads the installer.
pref("hune.update.page", "https://github.com/hune-browser/hune/releases/latest");
// Set by Hune: the version the install script was started for, and a
// version whose automatic install failed (the installer is offered for it
// instead of trying again at every start).
pref("hune.update.attempted", "");
pref("hune.update.failedVersion", "");
// Set by Hune: the number (1 to 100) this install drew for a release with
// a staged rollout, as `<version>:<n>`; the release is taken only when n is
// at most its signed rollout share. Local only, never sent.
pref("hune.update.rolloutDraw", "");
// Set by Hune: the highest signed `seq` of a release manifest seen; one
// signed earlier is refused (an old manifest served again). Local only.
pref("hune.update.seq", "");
// The signed notes of the release HuneUpdate is offering, as JSON
// ({ "version": "1.0.2", "notes": { "en": [...] } }), kept for the local
// What's new page shown once after the restart (#182); read and cleared by
// that page. Empty: none.
pref("hune.update.notes", "");
// The version whose What's new page was last shown or skipped (#182): the
// page opens once after Hune moves to a newer version, never on a fresh
// profile or again at the next launch.
pref("hune.whatsNew.seenVersion", "");
// Whether the What's new page opens after an update (#182). On by default:
// it is the only place a user reads what an update changed; false skips the
// page (the version is still recorded) for people who want updates silent.
pref("hune.whatsNew.enabled", true);
// The version the updater restarts into (#252), set right before it quits
// and cleared at the next start: What's new opens there even when the
// profile is young or the build it updated from had no What's new module.
pref("hune.update.pendingWhatsNew", "");
// Optional packs (docs/light.md "Optional packs"): files a light package
// (package.ts --packs) leaves out, fetched once at the first start from
// <baseUrl><sha256>.dll and checked against the SHA-256 written into the
// build. https only. A full package (the default) fetches nothing. The
// installer reads this default too (hune/installer.ts): a setup for all
// users fetches the packs from it.
pref("hune.packs.baseUrl", "https://dl.hunebrowser.app/packs/");
// Set by Hune: the install folder and pack list last checked by SHA-256.
pref("hune.packs.checked", "");
// confused_fox.pdf is removed from the package (hune/apply.ts): the "Open
// with" fallback that opens it is off, Windows' settings page is used.
pref("browser.shell.setDefaultPDFHandler.useOpenWith", false);

// ---------------------------------------------------------------------------
// Telemetry, studies, experiments, crash reports
// ---------------------------------------------------------------------------
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.usage.uploadEnabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.server", "data:,");
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("toolkit.telemetry.coverage.opt-out", true);
pref("toolkit.coverage.opt-out", true);
pref("toolkit.coverage.endpoint.base", "");
pref("browser.ping-centre.telemetry", false);
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("app.shield.optoutstudies.enabled", false);
pref("app.normandy.enabled", false);
pref("app.normandy.api_url", "");
pref("messaging-system.rsexperimentloader.enabled", false);
pref("nimbus.telemetry.targetingContextEnabled", false);
pref("breakpad.reportURL", "");
pref("browser.tabs.crashReporting.sendReport", false);
pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
pref("dom.private-attribution.submission.enabled", false);
pref("browser.urlbar.quicksuggest.dataCollection.enabled", false);
pref("network.trr.confirmation_telemetry_enabled", false);
pref("browser.discovery.enabled", false);
pref("extensions.getAddons.showPane", false);
// The add-on metadata cache sent the ids of the installed add-ons to
// services.addons.mozilla.org once a day; the add-ons page shows what the
// add-ons carry instead (docs/connections.md).
pref("extensions.getAddons.cache.enabled", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);
pref("browser.preferences.moreFromMozilla", false);
pref("browser.contentblocking.report.lockwise.enabled", false);
pref("browser.contentblocking.report.monitor.enabled", false);

// ---------------------------------------------------------------------------
// New tab and address bar: no sponsored content, no remote suggestions
// ---------------------------------------------------------------------------
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.newtabpage.activity-stream.showSponsoredCheckboxes", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.newtabpage.activity-stream.feeds.topsites", true);
pref("browser.newtabpage.activity-stream.default.sites", "");
pref("browser.newtabpage.activity-stream.feeds.snippets", false);
pref("browser.newtabpage.activity-stream.feeds.weatherfeed", false);
pref("browser.newtabpage.activity-stream.showWeather", false);
pref("browser.newtabpage.activity-stream.system.showWeather", false);
pref("browser.newtabpage.activity-stream.feeds.discoverystreamfeed", false);
pref("browser.newtabpage.activity-stream.discoverystream.enabled", false);
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons", false);
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features", false);
pref("browser.newtabpage.activity-stream.unifiedAds.tiles.enabled", false);
pref("browser.newtabpage.activity-stream.unifiedAds.spocs.enabled", false);
pref("browser.topsites.contile.enabled", false);
pref("browser.topsites.useRemoteSetting", false);
pref("extensions.pocket.enabled", false);
// Off by default, not locked: Settings > Search turns both on.
pref("browser.search.suggest.enabled", false);
pref("browser.urlbar.suggest.searches", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("browser.urlbar.quicksuggest.enabled", false);
pref("browser.urlbar.suggest.trending", false);
pref("browser.urlbar.trending.featureGate", false);
pref("browser.urlbar.suggest.weather", false);
pref("browser.urlbar.weather.featureGate", false);
pref("browser.urlbar.suggest.yelp", false);
pref("browser.urlbar.suggest.fakespot", false);
pref("browser.urlbar.suggest.mdn", false);
pref("browser.urlbar.suggest.addons", false);
pref("browser.urlbar.suggest.pocket", false);
pref("browser.urlbar.addons.featureGate", false);
pref("browser.urlbar.mdn.featureGate", false);
pref("browser.urlbar.yelp.featureGate", false);
pref("browser.urlbar.speculativeConnect.enabled", false);
pref("browser.search.update", false);
pref("browser.search.separatePrivateDefault", false);

// ---------------------------------------------------------------------------
// Accounts, sync, Pocket, VPN and other Mozilla services
// ---------------------------------------------------------------------------
pref("identity.fxaccounts.enabled", false);
pref("identity.fxaccounts.toolbar.enabled", false);
pref("identity.fxaccounts.pairing.enabled", false);
pref("identity.fxaccounts.commands.enabled", false);
pref("browser.tabs.firefox-view", false);
pref("browser.tabs.firefox-view-next", false);
pref("browser.vpn_promo.enabled", false);
pref("browser.promo.focus.enabled", false);
pref("browser.promo.pin.enabled", false);
pref("browser.contentblocking.report.vpn.enabled", false);
// about:protections still drew Firefox's VPN banner and mobile app card (#412).
pref("browser.contentblocking.report.hide_vpn_banner", true);
pref("browser.contentblocking.report.show_mobile_app", false);
// The local AI engine stays off. The page translator (hune://translations,
// Translate in the site panel) runs on its own engine (Bergamot, WebAssembly,
// not onnxruntime.dll), gated only by browser.translations.enable: on, set
// here so that Hune owns the value instead of inheriting it (RC6 G3, E2).
pref("browser.translations.enable", true);
pref("browser.ml.enable", false);
pref("browser.ml.chat.enabled", false);
pref("browser.ml.chat.shortcuts", false);
pref("browser.ml.linkPreview.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
pref("extensions.webcompat-reporter.enabled", false);
pref("browser.shopping.experience2023.enabled", false);
pref("browser.newtabpage.activity-stream.asrouter.providers.cfr", "");

// ---------------------------------------------------------------------------
// Background connections: captive portal, connectivity checks, prefetching
// ---------------------------------------------------------------------------
pref("network.captive-portal-service.enabled", false);
pref("network.connectivity-service.enabled", false);
pref("captivedetect.canonicalURL", "");
pref("network.prefetch-next", false);
pref("network.dns.disablePrefetch", true);
pref("network.dns.disablePrefetchFromHTTPS", true);
pref("network.predictor.enabled", false);
pref("network.predictor.enable-prefetch", false);
pref("network.http.speculative-parallel-limit", 0);
pref("browser.places.speculativeConnect.enabled", false);
pref("browser.send_pings", false);
pref("beacon.enabled", true);
pref("browser.safebrowsing.malware.enabled", false);
pref("browser.safebrowsing.phishing.enabled", false);
pref("browser.safebrowsing.downloads.enabled", false);
pref("browser.safebrowsing.downloads.remote.enabled", false);
pref("browser.safebrowsing.downloads.remote.url", "");
pref("browser.safebrowsing.provider.google.updateURL", "");
pref("browser.safebrowsing.provider.google.gethashURL", "");
pref("browser.safebrowsing.provider.google4.updateURL", "");
pref("browser.safebrowsing.provider.google4.gethashURL", "");
pref("browser.safebrowsing.provider.google5.updateURL", "");
pref("browser.safebrowsing.provider.google5.gethashURL", "");
pref("browser.safebrowsing.blockedURIs.enabled", false);
pref("geo.provider.network.url", "");
pref("geo.provider.use_gpsd", false);
pref("geo.provider.use_geoclue", false);
pref("browser.region.network.url", "");
pref("browser.region.update.enabled", false);
pref("media.gmp-gmpopenh264.enabled", true);
pref("media.gmp-manager.updateEnabled", true);
// #101: on a page in another language, the translator's panel opens by
// itself (once per site and session); Settings > General turns it off.
pref("browser.translations.automaticallyPopup", true);
pref("browser.contentanalysis.enabled", false);
pref("dom.push.connection.enabled", true);
pref("toolkit.backgroundtasks.enabled", false);

// ---------------------------------------------------------------------------
// Tracking protection, cookies, HTTPS
// ---------------------------------------------------------------------------
pref("browser.contentblocking.category", "strict");
pref("privacy.trackingprotection.enabled", true);
pref("privacy.trackingprotection.socialtracking.enabled", true);
pref("privacy.trackingprotection.emailtracking.enabled", true);
pref("privacy.fingerprintingProtection", true);
pref("network.cookie.cookieBehavior", 5);
// What Firefox's strict category sets beyond the prefs above, as defaults
// so a new profile has them from its first page and not only once Hune
// has chosen the category (hune.privacy.strictApplied, once the first
// window has started, #188; QA-REPORT.md finding 5).
pref("privacy.annotate_channels.strict_list.enabled", true);
pref("privacy.bounceTrackingProtection.mode", 1);
pref("privacy.trackingprotection.consentmanager.skip.pbmode.enabled", false);
pref("network.http.referer.disallowCrossSiteRelaxingDefault.top_navigation", true);
pref("privacy.partition.network_state.ocsp_cache", true);
pref("privacy.query_stripping.enabled", true);
pref("privacy.query_stripping.enabled.pbmode", true);
pref("privacy.globalprivacycontrol.enabled", true);
pref("privacy.donottrackheader.enabled", false);
pref("network.http.referer.XOriginTrimmingPolicy", 2);
pref("dom.security.https_only_mode", true);
pref("dom.security.https_only_mode_send_http_background_request", false);
pref("security.ssl.require_safe_negotiation", true);
pref("security.tls.enable_0rtt_data", false);
pref("network.trr.mode", 5);
pref("network.IDN_show_punycode", true);
pref("browser.urlbar.trimHttps", false);
pref("pdfjs.enableScripting", false);
pref("xpinstall.signatures.required", true);
pref("extensions.enabledScopes", 5);
pref("browser.download.start_downloads_in_tmp_dir", true);
pref("browser.helperApps.deleteTempFileOnExit", true);
pref("browser.uitour.enabled", false);
pref("permissions.manager.defaultsUrl", "");
pref("webchannel.allowObject.urlWhitelist", "");

// ---------------------------------------------------------------------------
// Mozilla's fixes that Hune's Firefox does not have yet
// ---------------------------------------------------------------------------
// Uploads streamed by fetch() reach the server empty when an extension reads
// request bodies (Mozilla bug 2106544). Firefox 162.0.2 turns them off, as
// here; sites then send the upload whole. Remove with a runtime of Firefox
// 162.0.2 or later (hune/upstream_prefs_test.ts fails until it is).
pref("dom.fetch.streaming_upload", false);

// ---------------------------------------------------------------------------
// DRM: off by default, switchable in settings. Hune requests no licence.
// ---------------------------------------------------------------------------
pref("media.eme.enabled", false);
pref("media.gmp-widevinecdm.enabled", false);
pref("media.gmp-widevinecdm.visible", true);
pref("media.gmp-widevinecdm.allow-chromium-update", false);
pref("browser.eme.ui.enabled", true);

// ---------------------------------------------------------------------------
// Light by default (G7): see gecko/docs/light.md for the source of each.
// Fission (site isolation) stays on.
// ---------------------------------------------------------------------------
// Three spare web processes wait in the background, as in Firefox: the
// first page of a session, the next site and a sleeping tab that wakes
// start in one at once. Off since G7 for memory; back on (one spare) for
// the blank first pages (#49) and the slow first YouTube load (bugs-coeur
// B5, JOURNAL.md 2026-12-05); three since #203: with one, a wake took 95 ms
// instead of 52 and a navigation to another site 74 instead of 44, for
// about 60 MB saved (docs/light.md, "Long uptime").
pref("dom.ipc.processPrelaunch.enabled", true);
pref("dom.ipc.processPrelaunch.fission.number", 3);
// Firefox keeps one "privileged about" process alive for about:newtab. Hune's
// new tab and home pages are served in the main process, so it stayed empty:
// about 20 MB for nothing. Private windows and about:protections still use
// it and now start it: 25 to 50 ms more for a private window
// (docs/light.md, "First cuts in memory").
pref("dom.ipc.keepProcessesAlive.privilegedabout", 0);
// The cached copy of Firefox's home page, built in that process during the
// session and at exit: Hune never shows that page.
pref("browser.startup.homepage.abouthome_cache.enabled", false);
pref("browser.tabs.unloadOnLowMemory", true);
pref("browser.low_commit_space_threshold_percent", 20);
// Firefox's low-memory unloader waits this long before unloading a tab (30
// min shipped). It reads the pref once, when it loads, so it keeps this delay
// whatever the Settings delay says; Hune's own sleep follows the setting.
// Hune writes nothing here: whether its module loads before Hune could write is not certain.
pref("browser.tabs.min_inactive_duration_before_unload", 1800000);
pref("browser.sessionstore.restore_on_demand", true);
pref("browser.sessionstore.restore_pinned_tabs_on_demand", true);
pref("browser.sessionstore.restore_tabs_lazily", true);
pref("browser.sessionstore.interval", 60000);
// What a page keeps in sessionStorage comes back with a tab that slept or was
// restored only if the site's total is under this size, in bytes; past it
// nothing does. Firefox's 2 KB is less than one signed token (4 KB): a site
// that keeps its sign-in there asked to sign in again after every sleep, which
// Firefox does only when memory is short and Hune after 30 minutes (#174).
// 20 such sites of 80 KB asleep: 10 ms more per session save (docs/light.md).
pref("browser.sessionstore.dom_storage_limit", 262144);
pref("media.autoplay.default", 1);
// Full screen (a video, a game): no black fade in and out (Firefox's
// "200 200" ms). The "is now full screen" notice guards against a page
// drawing a fake browser bar, so it stays, but as a small card shown for
// 2.5 s (Firefox: 3 s; it was 1.5 s, short once the 140 ms fades have run),
// styled in fullscreen.css (#136).
pref("full-screen-api.transition-duration.enter", "0 0");
pref("full-screen-api.transition-duration.leave", "0 0");
pref("full-screen-api.warning.timeout", 2500);
// Same notice when a site takes the keyboard in full screen (Esc held).
pref("full-screen-api.keyboardlock-warning.timeout", 2500);
pref("media.autoplay.blocking_policy", 0);
pref("browser.newtab.preload", false);
// Floorp's inactivity unloading: tabs unused for 30 min go to sleep, and only
// then (no memory rule, #259). Firefox's discard keeps history, scroll and
// form data through session restore.
pref("hune.tabs.autoUnload", '{"enabled":true,"minInactiveMinutes":30,"excludePatterns":[]}');
pref("hune.memory.idleReclaim", '{"enabled":true,"idleThresholdSec":300,"pollIntervalSec":60,"minIntervalSec":600,"minResidentMB":600,"reclaimOnGhostWindows":true}');
// RC6 G2 (docs/light.md, "Page speed pass of RC6"): search results sorted
// by topic, off. Firefox keeps a domain-to-category map, synced through
// Remote Settings into the profile, and applies it to every search results
// page only to fill a telemetry ping that is never uploaded (upload is off
// above). Nothing the user sees changes; the work stops.
pref("browser.search.serpEventTelemetryCategorization.enabled", false);

// ---------------------------------------------------------------------------
// Interface defaults
// ---------------------------------------------------------------------------
// No default bookmarks at any start (RC17, shot 81). The policy
// NoDefaultBookmarks (policies.json) keeps default-bookmarks.html out of a
// new or rebuilt places.sqlite; these two keep Firefox's startup from
// replacing the bookmarks with that set or with a bookmarks.html left in
// the profile (PlacesBrowserStartup). Firefox's own defaults, written here
// so no later default can turn them on. Firefox's default set in an
// imported profile is left behind by the importer (HuneImportCore).
pref("browser.bookmarks.restore_default_bookmarks", false);
pref("browser.places.importBookmarksHTML", false);
// RC18: Firefox's default folder that an import before RC18 brought in is
// taken out once, in the one proven case (HuneBookmarkDefaults.sys.mjs);
// true once done.
pref("hune.bookmarks.mozillaDefaultsCleaned", false);
pref("browser.startup.page", 3);
pref("browser.tabs.warnOnClose", false);
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.compactmode.show", true);
pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
pref("svg.context-properties.content.enabled", true);
pref("layout.css.prefers-color-scheme.content-override", 2);
// No Windows start-up skeleton: it draws a window from the colours Firefox
// saved at the last exit (a dark frame on a dark system) before Hune's theme
// exists, then the real theme replaces it (Thomas, RC4 test). The first frame
// is Hune's own frame colour instead (hune-theme/early.ts, firstPaintCss).
pref("browser.startup.preXulSkeletonUI", false);
pref("browser.theme.toolbar-theme", 2);
pref("browser.theme.content-theme", 2);
// Web pages follow Hune's day and night (prefers-color-scheme), Settings >
// Appearance can turn it off; then they follow Windows (RC6, G1). Already
// what Hune did: the pref only makes it a choice.
pref("hune.theme.sitesFollow", true);
// Responsive design mode: no "reload needed" notice over the page; the
// mode's notices are removed when it closes (hune-theme/devtools.ts, E3).
pref("devtools.responsive.reloadNotification.enabled", false);
// Bookmarked sites with no icon get it in the background, once a day, a few
// at a time, over https only and with no cookies; the history's sites are
// never asked unprompted (hune/chrome/modules/HuneFavicons.sys.mjs, RC6 D2,
// docs/connections.md).
pref("hune.favicons.auto", true);
// Empty: Firefox uses the system's language when it is built in
// (hune/langpacks.ts), English otherwise. Also the language of Hune's own
// pages; chosen in the onboarding or in Settings > Language.
pref("intl.locale.requested", "");
// The taskbar icon picker (Windows) offers Floorp's and Firefox's icons.
pref("browser.shell.customIcon.enabled", false);
pref("hune.theme.mode", "system");
pref("hune.compact.enabled", false);
// Hune's own shortcuts changed or turned off in Settings > Shortcuts
// (palette, compact, history): JSON, empty means Firefox's keys
// (browser-features/chrome/common/hune-theme/shortcuts.ts).
pref("hune.shortcuts", "{}");

// ---------------------------------------------------------------------------
// Layout (G5): vertical tabs in a left sidebar, the page as an inset card.
// The look itself is hune/chrome/theme/hune.css.
// ---------------------------------------------------------------------------
pref("sidebar.revamp", true);
pref("sidebar.verticalTabs", true);
pref("sidebar.visibility", "always-show");
// Hune moves the sidebar itself (icons only: hune-theme/icons-motion.ts;
// compact mode: compact.css). Firefox's own view transition on top of it
// stretched a snapshot of the tab list, the labels squashed into glyphs
// while the sidebar opened or closed (RC11, B1).
pref("sidebar.animation.enabled", false);
pref("sidebar.verticalTabs.dragToPinPromo.dismissed", true);
pref("sidebar.main.tools", "bookmarks,history");
pref("sidebar.new-sidebar.has-used", true);
pref("hune.panelSidebar.enabled", false);
pref("browser.tabs.inTitlebar", 1);
pref("browser.uidensity", 0);

// ---------------------------------------------------------------------------
// Features (G6)
// ---------------------------------------------------------------------------
// Ctrl+Tab: most recently used order with page previews.
pref("browser.ctrlTab.sortByRecentlyUsed", true);
// Tab folders: Firefox tab groups, shown in the vertical tab list.
pref("browser.tabs.groups.enabled", true);

// ---------------------------------------------------------------------------
// Onboarding (G8): about:welcome, opened once on first run.
// ---------------------------------------------------------------------------
pref("hune.onboarding.done", false);
pref("hune.onboarding.shown", false);
// Firefox's import wizard opens in a settings tab (not a standalone window).
pref("browser.migrate.content-modal.about-welcome-behavior", "default");

// G10: no saved addresses or cards by default (Firefox would offer to
// remember them); passwords stay on, local only.
pref("extensions.formautofill.addresses.enabled", false);
pref("extensions.formautofill.creditCards.enabled", false);
// With a primary password: lock the saved passwords again after this many
// minutes without a key or the mouse (HunePasswordLock); 0: never while
// Hune runs. Firefox only locks when it closes.
pref("hune.passwords.lockAfterMinutes", 15);
// hune://passwords offers a primary password until "Not now".
pref("hune.passwords.lockOfferClosed", false);
// Firefox's own password sidebar (View > Sidebar > Passwords) asks for the
// Windows sign-in before it shows, copies, edits or exports a password, as
// Hune's page does; Firefox leaves it off.
pref("signon.management.page.os-auth.locked.enabled", true);
// Set once per profile by HunePasswordGuard, which takes back the "off"
// Firefox writes into a new profile.
pref("hune.passwords.osAuthDefaultKept", false);
// PDF viewer: no "PDFs just got easier" promo bar.
pref("pdfjs.featuresNotificationDismissed", true);
// Firefox 161 decides with an impression budget, not the pref above
// (chrome/pdfjs/content/PdfJsFeaturesNotification.sys.mjs): 0 means never.
pref("pdfjs.featuresNotificationImpressionLimit", 0);
// about:pdf: no "Make Hune your go-to PDF editor" card at its foot (#420).
pref("browser.aboutpdf.promo.dismissed", true);

// Ctrl+T opens the launcher (blurred window, floating address field) over the
// current page and opens no tab until a destination is validated there
// (Thomas, RC4 test); the "+" button opens the plain new tab page.
pref("hune.launcher.enabled", true);
// Where a new tab opens: -1 Firefox's place, 0 at the end, 1 next to the
// current tab. Floorp's "tab" feature wrote it at every start; that feature
// is left out of the bundle (browser-features/chrome/common/mod.ts) and the
// new tab command (workspaces override of BrowserCommands.openTab) reads it
// with no default, so on a new profile Ctrl+T and the "+" button did
// nothing (JOURNAL.md 2026-12-05, "Ctrl+T does nothing").
pref("hune.browser.tabs.openNewTabPosition", -1);
// New tab page sections (clock and greeting, the links under the search
// field, the tasks button), chosen in its own panel and in Settings >
// Appearance > New tab. Weather is off: when on,
// the typed city goes to Open-Meteo (docs/connections.md).
pref("hune.newtab.clock", true);
pref("hune.newtab.frequent", true);
pref("hune.newtab.tasks", true);
// The tasks themselves (JSON list), kept on this device only.
pref("hune.newtab.tasks.items", "[]");
// The night picture with the orange horizon (off: the plain starry night).
pref("hune.newtab.glow", true);
// New tab wallpaper (Settings > Wallpaper): "dunes" (Hune's deserts, day
// and night), "colour", "gradient", "photos" (the photo pack, one photo per
// launch) or "custom" (an image the user picked, copied into the profile as
// hune-newtab-background; it never leaves the device).
// Floorp's shortcuts without its zen mode (Ctrl+Alt+Z hid the top bar):
// Hune's compact modes on Ctrl+B do that job. F2 keeps the command palette.
pref("hune.keyboardshortcut.config", "{\"schemaVersion\":2,\"enabled\":true,\"shortcuts\":{\"floorp-toggle-command-palette\":{\"key\":\"F2\",\"modifiers\":{\"alt\":false,\"ctrl\":false,\"meta\":false,\"shift\":false},\"action\":\"floorp-toggle-command-palette\"}}}");

// When old sleeping tabs outside folders fold under the "Earlier" heading
// (hune.tabs.foldEarlier, off by default: prefs/sidebar.js), the fold starts
// closed, so a long list stays short (the heading opens it).
pref("hune.tabs.earlierFolded", true);
pref("hune.newtab.background", "dunes");
// Colour: a token name (base, sand, honey, rose, sage) or "#rrggbb".
pref("hune.newtab.background.colour", "base");
// Gradient: dusk, dunes, honey, rose or sage.
pref("hune.newtab.background.gradient", "dusk");
// Photo pack address (https, a photos.json with the pictures next to it).
// Empty on purpose: no pack is fetched and no request is made until one is
// set; Hune would then check it at most once a week (docs/connections.md).
pref("hune.wallpaper.packUrl", "");
// Whether the tasks drawer stays open from one new tab to the next.
pref("hune.newtab.tasks.open", false);
pref("hune.newtab.weather", false);
pref("hune.newtab.weather.city", "");
// New spaces share the cookies and sign-ins: the space card's "Its own
// cookies and sign-ins" box starts unticked, ticked when this is on
// (Thomas, 2026-12-22, UX page 14; it was on since 2026-12-03). Spaces
// already made keep their cookies.
pref("hune.spaces.ownContainer", false);
// "Signed in from Work · Open there" (UX page 14, Thomas, 2026-12-22): Hune
// notes "this site, this space" when a sign-in form is sent and offers that
// space in the list under a sign-in field of a space with other cookies.
// Settings > Tabs and spaces.
pref("hune.spaces.signinOffer", true);
// Its notes, JSON: site, space id and time only, on this device, cleared with
// history or site data (also when Hune closes, HuneSigninNotes.sys.mjs), a
// deleted space or the switch turned off.
pref("hune.spaces.signinNotes", "[]");
// The sites the user chose "Don't offer for this site" for, JSON; cleared
// with history.
pref("hune.spaces.signinIgnored", "[]");
// Videos and spaces (Thomas, 2026-12-05, bugs-coeur B7), both switches in
// Settings > Tabs. Switching space pauses the videos playing in the space
// left; music and picture-in-picture keep playing (hune-media).
pref("hune.media.pauseVideosOnSpaceSwitch", true);
// Switching tab leaves a video alone; on, Firefox moves a playing video to
// its floating player. Off, as in Firefox, until the user wants it.
pref("media.videocontrols.picture-in-picture.enable-when-switching-tabs.enabled", false);
// No floating picture-in-picture button over videos (Thomas, 2026-12-06,
// issue 57): it sat on top of every player. The player stays in the menu.
pref("media.videocontrols.picture-in-picture.video-toggle.enabled", false);
// Folding a tab folder puts its tabs to sleep (Thomas, 2026-12-03).
pref("hune.tabs.folderSleep", true);
// ...but only after this many seconds folded, so a folder opened again soon
// keeps its tabs awake (Thomas, RC4 test: they slept at once). 0: at once.
pref("hune.tabs.folderSleepDelay", 600);
// A new folder starts with the star icon; off: with no icon (the editor
// also has a "no icon" choice).
pref("hune.tabs.folderIcon", true);
// RC5's kept folders (JSON by folder id): RC6 opens them once as plain
// folders, then empties it (a folder stays until deleted, like a tab).
pref("hune.tabs.kept", "{}");
// "New tab" at the head of the sidebar, hidden by a setting ("New folder"
// is in the panel's right-click menu since RC6).
pref("hune.sidebar.showNewTab", true);
// Ctrl+H, the View menu and the sidebar picker open hune://history and
// hune://bookmarks, never Firefox's History and Bookmarks side panels
// (#281); on, the side panels come back (hune-pages/index.ts).
pref("hune.sidebar.upstreamPanels", false);
// RC6 (B6): a tab dragged onto the page shows the split's two drop zones,
// left and right, and splits there (split-view-tab-drop.ts).
pref("hune.splitView.dragToSplitCreate.enabled", true);
// RC6: "Closed - Undo" after a tab or a folder closes (hune-tabs/undo.ts),
// off until the user turns it on (Settings > Tabs and spaces).
pref("hune.tabs.undoClose", false);
// Cookie banners hidden on web pages (hune/chrome/theme/cookies.css): Firefox
// 161 has no cookie banner service left (Thomas, 2026-12-03).
pref("hune.cookies.hideBanners", true);
// Set by Hune once it has chosen strict tracking protection for the profile
// (Firefox recomputes the category from its own prefs at startup, so a
// default value alone ends up as "standard").
pref("hune.privacy.strictApplied", false);

// Glance: a link clicked with this modifier opens in a floating card over
// the page. "alt" (default), "ctrl-alt" or "off". Not Shift, which already
// opens links in a new window and is used for that.
pref("hune.glance.modifier", "alt");

// Menu items hidden in the page and tab menus (Settings > Menus): element
// ids, comma separated. By default the ones most people never use: e-mail
// a file, desktop background, send to device, the AI "smart" entries and
// the mini window; and the ones Hune does another way: containers (a space
// keeps its own), select all tabs, bookmark tab (the star). The tab menu keeps
// four groups (hune-theme/controller.ts TAB_MENU_GROUPS) and hides the rest
// (#104): new tab, bookmark selected, notes, move, send, share, close
// duplicates, private container, external browser.
pref("hune.menus.hidden", "context_reopenInContainer,context-openlinkinusercontext-menu,context_selectAllTabs,context_bookmarkTab,context-sendimage,context-sendvideo,context-sendaudio,context-setDesktopBackground,context-sendlinktodevice,context-sendpagetodevice,context-openlinksmartwindow,context-create-aitab,context_createAITab,context-use-mini-window,context-inspect-a11y,use-relay-mask,context_askChat,context_askChatSummarize,context_openANewTab,context_bookmarkSelectedTabs,context_addNote,context_editNote,context_moveTabOptions,context_sendTabToDevice,context_shareSelectedTabs,context_closeDuplicateTabs,context_toggleToPrivateContainer,context_openInExternalBrowser");

// Spaces on. Off, the sidebar shows no space, and an import makes no space
// for a container with a second account of a site (#332): nobody would see it.
pref("hune.workspaces.enabled", true);

// Space snapshots (right click the space's name): addresses and titles of a
// space's tabs, at most five per space, kept in the profile. JSON.
pref("hune.spaces.snapshots", "");

// Arc import (hune/chrome/pages/import.js): the Arc tabs already brought, as
// a JSON list of digests (the first 128 bits of the SHA-256 of the salt below
// and the tab's space, folder and address, hex), so a second import does not
// open them again. No address is kept in clear text; someone holding the whole
// profile (salt included) can still test an address they guess.
pref("hune.import.arcTabs", "[]");
// The salt of those digests: random, made at the first Arc import, never
// logged. It stops a table of digests worked out in advance from matching.
pref("hune.import.arcSalt", "");
// The containers an import made for spaces with their own cookies (#332), as
// JSON: "<browser>/<profile folder>/<its container>" to Hune's container, so
// that importing the same profile again finds the same ones. No site, no
// account.
pref("hune.import.containers", "{}");
// A browser key (firefox, zen, chrome...) shown as the default browser in the
// import step instead of the one Windows reports. Empty: read Windows. Only
// QA sets it: the runner's own default browser is not one of the planted ones.
pref("hune.import.defaultBrowser", "");

// Default browser reminder (hune/chrome/modules/HuneDefaultReminder.sys.mjs):
// one card on the 3rd launch when Hune is not the default. "enabled" false
// turns it off; "launches" and "done" are the module's own state.
pref("hune.defaultReminder.enabled", true);
pref("hune.defaultReminder.launches", 0);
pref("hune.defaultReminder.done", false);

// Find in page (lot 13, notices): the matches in Hune's dusk instead of
// Firefox's magenta (#ef0fff, every match) and green (#38d878, the current
// one), the current one filled. Pages are drawn by their own
// colours, so one pair serves day and night.
pref("ui.textHighlightBackground", "#F3D2BC");
pref("ui.textHighlightForeground", "#2B2118");
pref("ui.textSelectAttentionBackground", "#E0763A");
pref("ui.textSelectAttentionForeground", "#FFFFFF");

// ---------------------------------------------------------------------------
// Hune's blocker (#407, docs/blocker.md)
// ---------------------------------------------------------------------------
// Ads and trackers blocked by Hune itself, without an extension
// (HuneBlocker.sys.mjs); Settings > Privacy & security turns it off.
pref("hune.blocker.enabled", true);
// The compiled lists in use (0: none yet).
pref("hune.blocker.build", 0);
// Another ad blocker that was on when last seen (its id), and where Hune's
// goes on beside it: "all" windows, "private" ones only, or "none".
pref("hune.blocker.other", "");
pref("hune.blocker.windows", "all");
// "|" separated list addresses instead of the built-in ones (tests).
pref("hune.blocker.sources", "");
// Gecko's request classifier, used by the blocker, must stay its own: no
// copy of the tracking protection prefs over it, and Firefox's tracking
// protection goes on beside it (both are on in Nightly only).
pref("privacy.trackingprotection.content.mirror.mode", 0);
pref("privacy.trackingprotection.urlclassifier.disable_for_channel_classifier", false);
