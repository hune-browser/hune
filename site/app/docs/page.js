import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { DocsNav } from '../../components/DocsNav';
import { repo } from '../../components/links';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import './docs.css';

export const metadata = {
  title: { absolute: 'Hune docs: architecture, privacy, import and updates | Hune' },
  description: 'How Hune is built on Gecko: its architecture, privacy defaults, how it imports and updates, and how it is tested, with links to the repository.',
  alternates: { canonical: '/docs' },
  openGraph: { type: 'website', siteName: 'Hune', title: 'Hune docs: architecture, privacy, import and updates | Hune', description: 'How Hune is built on Gecko: its architecture, privacy defaults, how it imports and updates, and how it is tested, with links to the repository.', url: '/docs', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title: 'Hune docs: architecture, privacy, import and updates | Hune', description: 'How Hune is built on Gecko: its architecture, privacy defaults, how it imports and updates, and how it is tested, with links to the repository.', images: ['/twitter-image'] },
};

// Everything is linked at the commit these pages were written against, so links keep working after the gecko branch is merged and deleted.
const PIN = '243e1ad';
const g = (path) => `${repo}/blob/${PIN}/${path}`;
const UPDATED = '2026-12-08';
// Where this page's source lives once the site branch is merged; the button below points at it
const EDIT = `${repo}/edit/site/site/app/docs/page.js`;

const toc = [
  ['overview', 'Overview'],
  ['architecture', 'Architecture'],
  ['engine', 'Engine and runtime'],
  ['layer', 'Hune’s layer'],
  ['interface', 'Interface'],
  ['privacy', 'Privacy'],
  ['performance', 'Performance'],
  ['import', 'Import'],
  ['extensions', 'Extensions and mods'],
  ['updates', 'Updates'],
  ['testing', 'Testing and QA'],
  ['building', 'Building from source'],
  ['contributing', 'Contributing'],
  ['licence', 'Licence'],
];

// A vertical flow of boxes: [title, line, line]. Lines are kept short so they stay readable on a phone.
function Flow({ id, title, desc, steps, accent = [] }) {
  const H = 84, GAP = 26, W = 360;
  const h = steps.length * H + (steps.length - 1) * GAP + 16;
  return (
    <svg className="d-diagram" viewBox={`0 0 ${W} ${h}`} role="img" aria-labelledby={`${id}-t ${id}-d`}>
      <title id={`${id}-t`}>{title}</title>
      <desc id={`${id}-d`}>{desc}</desc>
      {steps.map(([t, a, b], i) => {
        const y = 8 + i * (H + GAP);
        return (
          <g key={t}>
            <rect className={accent.includes(i) ? 'd-hi' : 'd-rect'} x="8" y={y} width={W - 16} height={H} rx="16" />
            <text className="d-t" x="24" y={y + 28}>{t}</text>
            <text x="24" y={y + 50}>{a}</text>
            {b && <text x="24" y={y + 68}>{b}</text>}
            {i < steps.length - 1 && <path className="d-arrow" d={`M${W / 2} ${y + H + 4}v${GAP - 12}M${W / 2 - 5} ${y + H + GAP - 12}l5 6 5-6`} />}
          </g>
        );
      })}
    </svg>
  );
}

const layers = [
  ['1. Gecko runtime', 'Firefox 161, prebuilt by Floorp', 'Pinned by sha256, never compiled here'],
  ['2. Floorp v12.21.4', 'Interface tree in gecko/ (Deno, Vite,', 'SolidJS), edited as little as possible'],
  ['3. Hune’s layer', 'gecko/hune/: branding, prefs, policies,', 'theme, pages, and the hune-* features'],
  ['4. package.ts', 'Portable zip and Windows installer,', 'with a signed release manifest'],
];
const startup = [
  ['hune.exe starts', 'The runtime’s main program, renamed', 'Profile in %APPDATA%\\Hune'],
  ['Defaults and policies are read', 'Hune’s prefs, hune/prefs/hune.js, and', 'the enterprise policies.json'],
  ['The window opens', 'Floorp’s interface code, with Hune’s', 'hune-* features and theme on top'],
  ['Hune’s pages load on demand', 'New tab, welcome and settings are', 'served as chrome://hune-* pages'],
];
const importFlow = [
  ['Pick a source', 'In the welcome tour, or in Settings:', 'Firefox, Zen or a Chromium browser'],
  ['Read it, once', 'Bookmarks, history, cookies, passwords,', 'open tabs; Chromium passwords by CSV'],
  ['Write into Hune’s profile', 'Progress shows: waiting, running, done,', 'with a summary of what was imported'],
  ['Fetch icons (optional)', 'Fills bookmark icons; it can be', 'cancelled'],
  ['Clean up', 'Secrets wiped from memory, never logged,', 'temporary copies deleted'],
];

const prefs = [
  {
    why: 'Telemetry points at nowhere, so even a missed switch has nothing to send to.',
    code: `pref("toolkit.telemetry.server", "data:,");
pref("app.normandy.enabled", false);
pref("datareporting.healthreport.uploadEnabled", false);`,
  },
  {
    why: 'Strict tracking protection is the default category; every tracker class and fingerprinting protection on, cookies partitioned per site.',
    code: `pref("browser.contentblocking.category", "strict");
pref("privacy.fingerprintingProtection", true);
pref("network.cookie.cookieBehavior", 5);`,
  },
  {
    why: 'Sites load over HTTPS only, with no plain-HTTP background request, and cross-site referrers are trimmed.',
    code: `pref("dom.security.https_only_mode", true);
pref("network.http.referer.XOriginTrimmingPolicy", 2);
pref("privacy.query_stripping.enabled", true);`,
  },
  {
    why: 'DRM is off by default. Hune requests no licence and downloads the module only if the user turns it on.',
    code: `pref("media.eme.enabled", false);`,
  },
  {
    why: 'One spare content process waits in the background instead of three, so the first page of a session starts in it.',
    code: `pref("dom.ipc.processPrelaunch.enabled", true);
pref("dom.ipc.processPrelaunch.fission.number", 1);`,
  },
  {
    why: 'Tabs sleep. Under low system memory Firefox unloads the least recently used; Hune’s own timer discards tabs unused for 30 minutes once the browser holds more than 1.5 GB.',
    code: `pref("browser.tabs.unloadOnLowMemory", true);
pref("hune.tabs.autoUnload",
  '{"enabled":true,"memoryThresholdMB":1536,"minInactiveMinutes":30,"excludePatterns":[]}');`,
  },
  {
    why: 'Session state is written every 60 seconds instead of 15: fewer disk writes, and a crash loses at most a minute of tab changes.',
    code: `pref("browser.sessionstore.interval", 60000);`,
  },
];

const shortcuts = [
  ['Ctrl+K', 'Command palette: open tabs, history, bookmarks, commands, search'],
  ['Ctrl+T', 'New tab, with a quick search first'],
  ['Ctrl+B', 'Compact mode: hide the tab sidebar and/or the top bar, reveal at the window edge'],
  ['Ctrl+Alt+Right / Left', 'Next or previous space'],
  ['Ctrl+1 to 9', 'The space of that number'],
  ['Ctrl+Tab', 'Next tab, most recently used first, with previews'],
  ['Ctrl+Alt+wheel', 'Zoom on a spot of the page; Esc goes back to 100 %'],
  ['Ctrl+L', 'Address bar'],
  ['Ctrl+Shift+T', 'Reopen the last closed tab'],
  ['Ctrl+M', 'Mute or unmute the tab'],
];

const idleHosts = [
  ['firefox.settings.services.mozilla.com', 'Remote Settings, at start and every 24 h: certificate revocation, blocklists, search configuration'],
  ['push.services.mozilla.com', 'Web push connection; nothing is sent until a site subscribes'],
  ['aus5.mozilla.org', 'Media plugin list, once a day, for the OpenH264 codec; Widevine is not downloaded'],
  ['ciscobinary.openh264.org', 'The OpenH264 codec, once, for H.264 in calls'],
  ['addons.mozilla.org and its version-check hosts', 'Add-on update checks, once a day'],
  ['dl.hunebrowser.app', 'Hune’s own update check, one request at each launch, in a build that carries a release key'],
];

function Src({ children }) {
  return <p className="d-src">Source: {children}</p>;
}

export default function Docs() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page d-page">
        <header className="r-head">
          <p className="m-kicker">Docs</p>
          <h1 className="m-title">How Hune works.</h1>
          <p className="m-lede">
            Notes for people who want to know what is under the hood: how Hune is built, what it does for privacy, how
            it stays light, how it imports, updates and is tested. Every statement comes from the{' '}
            <a href={repo}>repository</a> and each section names its file. Hune is at version 1: the latest release is on GitHub, and its Windows installer is not code-signed yet.
          </p>
          <p className="d-meta">
            <span>Last updated {UPDATED}, against commit <code>{PIN}</code></span>
            <a href={EDIT} rel="noopener noreferrer">Edit this page on GitHub</a>
          </p>
        </header>

        <div className="d-layout">
          <DocsNav items={toc} />

          <div className="d-main">
            <section id="overview" className="d-sec">
              <h2>Overview</h2>
              <div className="d-prose">
                <p>
                  Hune (/yn/, the top of the mast) is an open-source desktop browser on Gecko, the engine of Firefox. It
                  is a fork of Floorp with Hune’s own interface, pages and privacy defaults. It began on Servo, in Rust;
                  that code was removed, and the history is in git.
                </p>
                <p>Four principles guide it:</p>
                <ul className="c-list">
                  <li><strong>Fast and frugal.</strong> Low memory, a responsive interface, nothing loaded that is not needed. Every performance claim is measured before it is published.</li>
                  <li><strong>Beautiful.</strong> A designed interface, in day and night, not a default one.</li>
                  <li><strong>Useful.</strong> Features that change daily browsing, not a checklist.</li>
                  <li><strong>Private.</strong> Tracking blocked by default; user data stays on the device.</li>
                </ul>
                <p>
                  Hune moved from Servo to Gecko because Servo cannot yet play adaptive video, hold calls or play DRM.
                  Nothing from Microsoft or Google is used: no WebView2, no CEF.
                </p>
                <Src><a href={g('AGENTS.md')}>AGENTS.md</a>, Principles and Product scope.</Src>
              </div>
            </section>

            <section id="architecture" className="d-sec">
              <h2>Architecture</h2>
              <div className="d-prose">
                <p>A build is four stacked steps, read top to bottom in build order; the second and third figures show what happens at start and during an import.</p>
              </div>
              <div className="d-figs">
                <figure>
                  <Flow id="d-layers" title="The layers of a Hune build" desc="Gecko runtime, Floorp tree, Hune's layer, then packaging into a zip and an installer with a signed manifest." steps={layers} accent={[2]} />
                  <figcaption>The layers of a build.</figcaption>
                </figure>
                <figure>
                  <Flow id="d-start" title="What happens at start" desc="hune.exe starts, defaults and policies are read, the window opens with Hune's features, and Hune's pages load on demand." steps={startup} accent={[2]} />
                  <figcaption>From launch to the first window.</figcaption>
                </figure>
                <figure>
                  <Flow id="d-import" title="The import flow" desc="Pick a source, read it once, write into Hune's profile, optionally fetch icons, then clean up." steps={importFlow} accent={[4]} />
                  <figcaption>An import, from source to cleanup.</figcaption>
                </figure>
              </div>
              <div className="d-prose">
                <p>
                  Hune edits as few of Floorp’s files as possible and lists each in{' '}
                  <code>gecko/hune/TOUCHED.md</code>. Its own work sits in <code>gecko/hune/</code> and in{' '}
                  <code>browser-features/chrome/common/hune-*</code>, next to Floorp’s features.
                </p>
                <Src><a href={g('AGENTS.md')}>AGENTS.md</a>, Architecture; <a href={g('gecko/docs/hub.md')}>docs/hub.md</a>; the import steps from <a href={g('gecko/hune/qa.ts')}>hune/qa.ts</a>.</Src>
              </div>
            </section>

            <section id="engine" className="d-sec">
              <h2>Engine and runtime</h2>
              <div className="d-prose">
                <p>
                  <strong>The runtime is prebuilt.</strong> Hune packages Floorp’s prebuilt Firefox 161 runtime, pinned
                  in <code>gecko/floorp-runtime.lock.json</code> with its sha256 (checked at build). The download is
                  142 MB for Windows and is cached.
                </p>
                <p>
                  <strong>Hune never compiles Gecko.</strong> A step that would need it is stopped and written down. A
                  build downloads the locked runtime, builds the interface with Deno and Vite, and applies Hune’s branding,
                  prefs, policies and theme.
                </p>
                <p>
                  <strong>Floorp’s tree</strong> is imported at the release recorded in <code>gecko/hune/upstream.json</code>{' '}
                  (v12.21.4). <code>hune/upstream.ts</code> tracks new Floorp releases and Firefox security releases, and{' '}
                  <code>docs/upstream.md</code> gives the three-way update procedure.
                </p>
                <p>
                  Hune’s twelve interface languages are Mozilla’s language packs, built in with no download at run time and
                  pinned in <code>langpacks.lock.json</code>.
                </p>
                <Src><a href={g('gecko/docs/upstream.md')}>docs/upstream.md</a>, <a href={g('docs/building.md')}>docs/building.md</a>, <a href={g('gecko/HANDOFF.md')}>HANDOFF.md</a>.</Src>
              </div>
            </section>

            <section id="layer" className="d-sec">
              <h2>Hune’s layer</h2>
              <div className="d-prose">
                <p>
                  <code>gecko/hune/</code> holds branding, preferences, enterprise policies, the theme, Hune’s own pages
                  (new tab, welcome, settings and more, served as <code>chrome://hune-*</code>) and the scripts that package,
                  check and test.
                </p>
                <h3>Preferences, with reasons</h3>
                <p>
                  Prefs are appended to the runtime’s default preferences by <code>hune/apply.ts</code>, so they win over
                  Firefox’s and Floorp’s. They are defaults, not locks: the user can change them in settings or{' '}
                  <code>hune://config</code>. Each has its reason in the file; seven real examples:
                </p>
              </div>
              <div className="d-prefs">
                {prefs.map((p) => (
                  <div key={p.code} className="d-pref">
                    <p>{p.why}</p>
                    <pre className="d-code"><code>{p.code}</code></pre>
                  </div>
                ))}
              </div>
              <div className="d-prose">
                <h3>Enterprise policies</h3>
                <p>
                  <code>hune/policies/policies.json</code> sets what a preference cannot: Firefox’s updater, telemetry,
                  studies, feedback commands, Pocket, Firefox accounts, the default-browser agent and prompt, the Mozilla
                  default bookmarks, the first-run and post-update pages, captive portal and network prediction, Firefox
                  Suggest, the Firefox home, user messaging, the search engines and encrypted media.
                </p>
                <h3>Features are modules</h3>
                <p>
                  Hune’s features live in fifteen <code>hune-*</code> folders of <code>browser-features/chrome/common/</code>:
                  copy, glance, launcher, media, menus, mods, pages, privacy, site, spaces, space-theme, split, tabs, theme
                  and zoom. Floorp’s command palette, split view, workspaces, tab auto-unload and idle memory reclaim are
                  kept and built on; 26 Floorp features were removed from the bundle.
                </p>
                <h3>Hune’s pages</h3>
                <p>
                  New tab, welcome, settings (thirteen sections, from General to About), bookmarks, history, downloads,
                  extensions, passwords and the memory page. Settings and these pages are available in twelve languages.
                  No “Floorp” or “Firefox” shows in the interface except in the credits, and <code>hune/strings.ts --check</code> enforces it.
                </p>
                <Src><a href={g('gecko/hune/prefs/hune.js')}>hune/prefs/hune.js</a>, <a href={g('gecko/hune/policies/policies.json')}>policies.json</a>, <a href={g('gecko/docs/hub.md')}>docs/hub.md</a>.</Src>
              </div>
            </section>

            <section id="interface" className="d-sec">
              <h2>Interface</h2>
              <div className="d-prose">
                <ul className="c-list">
                  <li><strong>Vertical tabs.</strong> The tabs run down a sidebar on the left, with day headings (Today, and earlier days) and the page as an inset card. The address bar can sit in the sidebar or at the top.</li>
                  <li><strong>Spaces.</strong> Separate sets of tabs, each with its own colour and icon, switched from a bar at the bottom of the sidebar or with Ctrl+Alt+Right and Left. Spaces keep their own cookies and snapshots.</li>
                  <li><strong>Folders.</strong> Group tabs into folders with a free colour and icon, made by dragging; a folded folder’s tabs can sleep.</li>
                  <li><strong>Compact mode.</strong> Ctrl+B hides the tab sidebar, the top bar, or both (a setting), and reveals them at the window edge.</li>
                  <li><strong>Split view.</strong> Two pages side by side in one window.</li>
                  <li><strong>Glance.</strong> A peek at a link without leaving the page.</li>
                  <li><strong>Command palette.</strong> Ctrl+K searches open tabs, history, bookmarks and commands.</li>
                </ul>
                <h3>Shortcuts</h3>
                <p>Hune keeps Firefox’s shortcuts and adds a few. A page that uses a key itself, like Ctrl+K for a link, keeps it. Ctrl+K, Ctrl+B and Ctrl+H can be changed or turned off in Settings, Shortcuts.</p>
              </div>
              <div className="d-table-wrap">
                <table className="d-table">
                  <thead><tr><th scope="col">Shortcut</th><th scope="col">Action</th></tr></thead>
                  <tbody>{shortcuts.map(([k, a]) => <tr key={k}><th scope="row"><code>{k}</code></th><td>{a}</td></tr>)}</tbody>
                </table>
              </div>
              <div className="d-prose">
                <p>The full list is in Settings and in the file below. On macOS read Cmd for Ctrl.</p>
                <Src><a href={g('gecko/docs/shortcuts.md')}>docs/shortcuts.md</a>, <a href={g('gecko/HANDOFF.md')}>HANDOFF.md</a>, <a href={g('gecko/docs/hub.md')}>docs/hub.md</a>.</Src>
              </div>
            </section>

            <section id="privacy" className="d-sec">
              <h2>Privacy</h2>
              <div className="d-prose">
                <p>
                  The defaults follow LibreWolf’s settings, checked against Firefox 161’s own pref names. They are
                  defaults, not locks. The plain-words version is the <a href="/privacy">privacy policy</a>.
                </p>
                <ul className="c-list">
                  <li><strong>Tracking.</strong> Strict tracking protection, with social and email tracker blocking, fingerprinting protection, cookie partitioning, query-string stripping, Global Privacy Control, trimmed cross-site referrers and HTTPS-only mode.</li>
                  <li><strong>Ads.</strong> uBlock Origin, offered in the welcome tour and ticked by default, installed from addons.mozilla.org when kept. Settings has a switch.</li>
                  <li><strong>No telemetry.</strong> Data reporting, telemetry pings, studies and experiments, crash report submission and sponsored new-tab content are off.</li>
                  <li><strong>DRM.</strong> Off, and downloaded only if the user turns it on.</li>
                  <li><strong>Translation</strong> runs on the device; the page text never leaves it. Only the language model for a pair is downloaded, once.</li>
                </ul>
                <h3>What connects on its own</h3>
                <p>
                  Measured on 2026-12-02 with <code>hune/netlog.ts</code>: a package started on an empty profile and left
                  idle for 120 seconds. The measurement is from before several later changes, so it should be run again
                  before it is quoted as current. It listed six hosts, each with a reason and a way to turn it off:
                </p>
              </div>
              <div className="d-table-wrap">
                <table className="d-table">
                  <thead><tr><th scope="col">Host</th><th scope="col">Why</th></tr></thead>
                  <tbody>{idleHosts.map(([h, w]) => <tr key={h}><th scope="row"><code>{h}</code></th><td>{w}</td></tr>)}</tbody>
                </table>
              </div>
              <div className="d-prose">
                <p>
                  Removed from the stock runtime: Google’s favicon service, Floorp’s release-note and notification
                  feeds, the Widevine download from Google, default web panels, and Safe Browsing, geolocation, region
                  lookup and prefetching.
                </p>
                <Src><a href={g('gecko/hune/prefs/hune.js')}>hune/prefs/hune.js</a>, <a href={g('gecko/docs/connections.md')}>docs/connections.md</a>.</Src>
              </div>
            </section>

            <section id="performance" className="d-sec">
              <h2>Performance</h2>
              <div className="d-prose">
                <p>
                  Hune changes a few things to use less memory and processor time. Fission, one process per site, stays
                  on: it is a security boundary.
                </p>
                <ul className="c-list">
                  <li><strong>Sleeping tabs.</strong> Discarded tabs keep history, scroll position and form data. Sites can be kept awake from settings.</li>
                  <li><strong>One spare process</strong> instead of three; it started the first page of a session faster against blank first pages, for about 20 to 30 MB more at idle on a PC.</li>
                  <li><strong>Idle reclaim.</strong> After 5 minutes of idle and above 600 MB, Hune asks Gecko to minimise memory.</li>
                  <li><strong>Lazy restore.</strong> Only the active tab loads at start; others load when clicked.</li>
                  <li><strong>No hidden new tab</strong> is kept ready in the background; Hune’s new tab is a small local page.</li>
                </ul>
                <p>
                  The figures so far are one measurement on one PC (2026-12-08): Hune, Zen, Firefox, Chrome and Edge, same local pages (DuckDuckGo was added on 2026-12-09, with a method note),
                  five rounds, median. Hune is ahead of the other Gecko browsers on memory, processes and page load, and behind Chrome
                  and Edge on idle memory, idle processor and start time. They are on the <a href="/compare">compare page</a>, with their
                  method and limits. Treat them as a snapshot: this is the first number to improve, not a final one.
                  The memory page in Hune shows how much sleeping tabs gave back.
                </p>
                <Src><a href={g('gecko/docs/light.md')}>docs/light.md</a>, which gives the Firefox default, Hune’s value and the source of each pref.</Src>
              </div>
            </section>

            <section id="import" className="d-sec">
              <h2>Import</h2>
              <div className="d-prose">
                <p>
                  Switching costs nothing. Hune imports once from Firefox (bookmarks, history, cookies, passwords, open
                  tabs) and from Chromium browsers (bookmarks and history, and passwords through a CSV export). The import
                  step offers the extensions found in the source profile, and an icon pass fills the bookmarks’ icons. No sync
                  service is planned for now.
                </p>
                <p>
                  Import code handles secrets, so the rules are fixed: they stay on the device, are never logged, are
                  wiped from memory after use, and temporary copies are deleted. Nothing taken from a real profile is
                  committed, not even as a test fixture; fixtures are built by hand.
                </p>
                <p>
                  The autotest checks imports on copies of real profiles, copying an allow list of files only: never{' '}
                  <code>logins.json</code>, <code>key4.db</code>, <code>Login Data</code> or form history. Its report holds
                  counts and categories, no URL or title.
                </p>
                <Src><a href={g('AGENTS.md')}>AGENTS.md</a>, Working rules; <a href={g('gecko/docs/autotest.md')}>docs/autotest.md</a>; <a href={g('gecko/hune/qa.ts')}>hune/qa.ts</a>.</Src>
              </div>
            </section>

            <section id="extensions" className="d-sec">
              <h2>Extensions and mods</h2>
              <div className="d-prose">
                <p>
                  Gecko runs WebExtensions as they are, from addons.mozilla.org, and Hune’s extensions page lists and manages them. <strong>Mods</strong> are CSS files for the interface or for sites, kept in the
                  profile’s <code>chrome/CSS</code> folder and switched on and off in settings. User scripts come later.
                </p>
                <Src><a href={g('AGENTS.md')}>AGENTS.md</a>, Product scope; <a href={g('gecko/HANDOFF.md')}>HANDOFF.md</a>, Mods.</Src>
              </div>
            </section>

            <section id="updates" className="d-sec">
              <h2>Updates</h2>
              <div className="d-prose">
                <p>Firefox’s own updater is off and removed. Hune checks for a release itself, once at each launch.</p>
                <ul className="c-list">
                  <li><strong>Signed manifest.</strong> Each release carries <code>hune-release.json</code>: version, date, file names, sizes, SHA-256 of the zip, the installer and every file, and an Ed25519 signature over all of it. The public key is in <code>hune/release-public-key.txt</code>; the private key lives only in the release environment of the repository.</li>
                  <li><strong>Refused.</strong> A bad signature, a wrong SHA-256, or a manifest signed earlier than one already seen (an old one served again).</li>
                  <li><strong>Only what changed.</strong> With an update server set, only changed files are downloaded, checked, swapped in place at restart, and rolled back if that fails. A full zip is used above 2,000 changed files or half the zip’s size.</li>
                  <li><strong>Staged rollout.</strong> A release can name a share of installs; each install draws a number once, kept locally and never sent.</li>
                  <li><strong>Installer.</strong> Per user by default, no administrator rights, profile kept on upgrade and uninstall.</li>
                </ul>
                <p>The release tooling is written and tested; no release has been made yet.</p>
                <Src><a href={g('gecko/docs/releases.md')}>docs/releases.md</a>, <a href={g('gecko/hune/prefs/hune.js')}>hune/prefs/hune.js</a>, Updates.</Src>
              </div>
            </section>

            <section id="testing" className="d-sec">
              <h2>Testing and QA</h2>
              <div className="d-prose">
                <p>
                  Before any commit, <code>deno run -A hune/check.ts</code> (format, lint, types, unit tests) and{' '}
                  <code>deno task test:host</code> pass. At the commit these pages were written against, Hune’s layer had
                  56 unit-test files and 27 scripts for QA and the autotest.
                </p>
                <p>
                  <code>hune/qa.ts</code> runs headless checks on a packaged build, each on a fresh profile and each recorded
                  in its own file: Hune’s pages in every language and theme (loaded, no console error from Hune, a
                  screenshot), onboarding, bookmarks, features such as spaces, palette, Glance, split view, mods and
                  import, offline start, the default-browser reminder, and the network at idle.
                </p>
                <p>
                  The <strong>autotest</strong> (<code>hune/autotest.ts</code>) goes further, on a real Windows PC with a real
                  window. It installs a build in a folder of its own, with no administrator rights, then runs five phases:
                </p>
                <ul className="c-list">
                  <li><strong>qa</strong>: the CI’s checks against the installed build.</li>
                  <li><strong>explore</strong>: every menu, Hune’s pages section by section with each safe control switched and put back, and window sizes, with layout rules checked after each action.</li>
                  <li><strong>monkey</strong>: seeded random bursts of actions, up to 30 tabs at once, looking for crashes, hangs, console errors, layout breaks and memory held after the run.</li>
                  <li><strong>import</strong>: copies of real profiles imported into a fresh Hune, counts compared.</li>
                  <li><strong>compare</strong>: start time, processes and memory, page load, scrolling and 10 tabs, Hune against Zen or Firefox on local pages.</li>
                  <li><strong>bench-browsers</strong>: a separate tool that runs the same measurements on Hune, Zen, Firefox, Chrome and Edge (bench-ddg adds DuckDuckGo, which cannot be driven), one throwaway profile each, rounds interleaved, medians; it only stops what it started and deletes what it made.</li>
                </ul>
                <p>
                  It removes everything it made and writes a report of counts and categories only. Findings have stable
                  ids, so two runs can be compared. What stays a human test: how it looks and feels, native drag and drop,
                  real accounts, DRM, sound and video quality, and the installer’s own screens.
                </p>
                <Src><a href={g('gecko/docs/autotest.md')}>docs/autotest.md</a>, <a href={g('gecko/hune/qa.ts')}>hune/qa.ts</a>, <a href={g('gecko/docs/verification-refonte.md')}>docs/verification-refonte.md</a> (the redesign’s pages, checked in both themes).</Src>
              </div>
            </section>

            <section id="building" className="d-sec">
              <h2>Building from source</h2>
              <div className="d-prose">
                <p>
                  Windows 10 or 11 on x86_64 is the main platform; Linux x86_64 builds too and macOS is not set up. You
                  need Deno 2.9 and Git. Inno Setup 6.7 builds the installer and rcedit sets the icon; both are optional.
                  Allow about 2 GB of disk. The first build takes 2 to 5 minutes.
                </p>
                <pre className="d-code"><code>{`cd gecko
deno install
deno run -A hune/package.ts --target windows --rcedit C:\\tools\\rcedit-x64.exe`}</code></pre>
                <p>
                  This writes a portable zip and an unpacked <code>hune.exe</code>, whose profile is in <code>%APPDATA%\Hune</code>,
                  never in Floorp’s folder. <code>--skip-ui-build</code> reuses the last interface build when no TypeScript
                  changed.
                </p>
                <p>Checks before a commit:</p>
                <pre className="d-code"><code>{`deno run -A hune/check.ts
deno task test:host
deno run -A hune/strings.ts --check
deno run -A hune/session-smoke.ts`}</code></pre>
                <Src><a href={g('docs/building.md')}>docs/building.md</a>.</Src>
              </div>
            </section>

            <section id="contributing" className="d-sec">
              <h2>Contributing</h2>
              <div className="d-prose">
                <p>
                  The work happens in the open, on <a href={repo}>GitHub</a>. To report a problem or suggest something,{' '}
                  <a href={`${repo}/issues`}>open an issue</a>; for a security problem, read{' '}
                  <a href={g('SECURITY.md')}>SECURITY.md</a> first. Code, comments, commits and documentation are in
                  English. Please read <a href={g('CONTRIBUTING.md')}>CONTRIBUTING.md</a> before a pull request.
                </p>
                <p>
                  Never commit profile data, cookies, passwords or any file read from a real browser profile. Dependencies
                  are well-maintained packages, and the reason for each is recorded.
                </p>
                <Src><a href={g('CONTRIBUTING.md')}>CONTRIBUTING.md</a>, <a href={g('AGENTS.md')}>AGENTS.md</a>, Working rules.</Src>
              </div>
            </section>

            <section id="licence" className="d-sec">
              <h2>Licence</h2>
              <div className="d-prose">
                <p>
                  Hune is released under the Mozilla Public License 2.0: anyone can use, change and remake it. What the
                  Windows package contains that others wrote, with each licence, is listed in{' '}
                  <a href={g('THIRD-PARTY-NOTICES.md')}>THIRD-PARTY-NOTICES.md</a>, which also says what is still missing.
                </p>
                <Src><a href={g('LICENSE')}>LICENSE</a>.</Src>
              </div>
            </section>

            <footer className="d-foot">
              <p>Last updated {UPDATED}. Found a mistake? <a href={EDIT} rel="noopener noreferrer">Edit this page on GitHub</a>.</p>
            </footer>
          </div>
        </div>
      </main>

      <Footer home={false} />
    </div>
  );
}
