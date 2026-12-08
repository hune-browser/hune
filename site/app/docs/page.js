import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { repo } from '../../components/links';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import './docs.css';

export const metadata = {
  title: 'Docs',
  alternates: { canonical: '/docs' },
  openGraph: { title: 'Docs | Hune', url: '/docs' },
  description: 'How Hune is built, what it does for privacy, how it stays light, how it updates and how it is tested. Every statement points at the repository.',
};

// Files on the gecko branch until it is merged into main (AGENTS.md, Roadmap)
const g = (path) => `${repo}/blob/gecko/${path}`;

const toc = [
  ['built', 'How it is built'],
  ['privacy', 'Privacy defaults'],
  ['light', 'How it stays light'],
  ['import', 'Import'],
  ['updates', 'Updates'],
  ['testing', 'Testing'],
  ['build', 'Build it yourself'],
  ['project', 'Licence and issues'],
];

function Diagram() {
  return (
    <svg className="d-diagram" viewBox="0 0 360 400" role="img" aria-labelledby="d-diagram-t d-diagram-d">
      <title id="d-diagram-t">How a Hune build is put together</title>
      <desc id="d-diagram-d">Four layers from the bottom up: Firefox 161 prebuilt runtime, Floorp v12.21.4 interface tree, Hune layer, then packaging into a zip and an installer, and a signed release manifest.</desc>
      <g className="d-box">
        <rect x="8" y="296" width="344" height="92" rx="16" />
        <rect className="d-hi" x="8" y="200" width="344" height="84" rx="16" />
        <rect x="8" y="116" width="344" height="72" rx="16" />
        <rect x="8" y="8" width="344" height="96" rx="16" />
      </g>
      <g className="d-label">
        <text x="24" y="324" className="d-t">1. Gecko runtime</text>
        <text x="24" y="346">Firefox 161, prebuilt by Floorp</text>
        <text x="24" y="366">Pinned by sha256. Never compiled here.</text>

        <text x="24" y="228" className="d-t">2. Floorp v12.21.4</text>
        <text x="24" y="250">Interface tree in gecko/ (Deno, Vite,</text>
        <text x="24" y="268">SolidJS), as few edits as possible.</text>

        <text x="24" y="144" className="d-t">3. Hune&#8217;s layer</text>
        <text x="24" y="166">gecko/hune/ and the hune-* features</text>

        <text x="24" y="36" className="d-t">4. package.ts</text>
        <text x="24" y="58">Portable zip and Windows installer,</text>
        <text x="24" y="78">with a signed release manifest.</text>
      </g>
      <g className="d-arrows" aria-hidden="true">
        <path d="M180 294v-10M175 289l5-5 5 5" />
        <path d="M180 198v-10M175 193l5-5 5 5" />
        <path d="M180 114v-10M175 109l5-5 5 5" />
      </g>
    </svg>
  );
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
            Short notes on how Hune is built, what it does for privacy, how it stays light, how it updates and how it is
            tested. Every statement comes from the <a href={repo}>repository</a>; each section says which file. Hune is
            pre-alpha and no public build exists yet.
          </p>
        </header>

        <nav className="d-toc" aria-label="On this page">
          {toc.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>)}
        </nav>

        <section id="built" className="c-block d-sec">
          <h2 className="c-h">How it is built</h2>
          <div className="d-cols">
            <div className="d-prose">
              <p>
                Hune is a desktop browser on Gecko, the engine of Firefox. It is a fork of Floorp with Hune’s own
                interface, pages and privacy defaults.
              </p>
              <p>
                <strong>The runtime is prebuilt.</strong> Hune packages Floorp’s prebuilt Firefox runtime, pinned in{' '}
                <code>gecko/floorp-runtime.lock.json</code> with its sha256. Hune never compiles Gecko: a step that
                would need it is stopped and written down.
              </p>
              <p>
                <strong>Floorp’s tree.</strong> <code>gecko/</code> holds Floorp’s source at the release recorded in{' '}
                <code>gecko/hune/upstream.json</code> (v12.21.4): Deno and Vite, with features in SolidJS and React
                pages. Hune edits as few of its files as possible and lists each one in{' '}
                <code>gecko/hune/TOUCHED.md</code>.
              </p>
              <p>
                <strong>Hune’s layer</strong> is <code>gecko/hune/</code>: branding, preferences (each with its reason),
                enterprise policies, the day and night theme, Hune’s own pages (new tab, welcome, settings, served as{' '}
                <code>chrome://hune-*</code>) and the scripts that package, check and test.
              </p>
              <p>
                <strong>Features are modules.</strong> Hune’s features live next to Floorp’s in{' '}
                <code>browser-features/chrome/common/hune-*</code>: spaces, tabs, split view, Glance, the launcher, mods,
                privacy, theme and more.
              </p>
              <p className="d-src">Source: <a href={`${repo}/blob/main/AGENTS.md`}>AGENTS.md</a>, Architecture.</p>
            </div>
            <Diagram />
          </div>
        </section>

        <section id="privacy" className="c-block d-sec">
          <h2 className="c-h">Privacy defaults</h2>
          <div className="d-prose">
            <p>
              Hune’s preferences are defaults, not locks: any of them can be changed in settings or in{' '}
              <code>hune://config</code>. The privacy section follows LibreWolf’s settings, checked against Firefox 161’s
              own preference names.
            </p>
            <ul className="c-list">
              <li><strong>Tracking.</strong> Firefox’s strict tracking protection is the default category, with social and email tracker blocking, fingerprinting protection, cookie partitioning, query-string stripping, Global Privacy Control, trimmed cross-site referrers and HTTPS-only mode.</li>
              <li><strong>Ads.</strong> Blocked through uBlock Origin, offered in the welcome tour and ticked by default. It is installed from addons.mozilla.org when the user keeps it.</li>
              <li><strong>Telemetry.</strong> Off: data reporting, telemetry pings, studies and experiments, crash report submission and Mozilla’s sponsored content on the new tab are all disabled.</li>
              <li><strong>DRM.</strong> Off by default and downloaded only if the user turns it on. Hune requests no licence.</li>
              <li><strong>Outgoing connections.</strong> Every connection Hune makes on its own was measured on an idle, empty profile for 120 seconds on 2026-12-02 and is listed with its reason and how to turn it off. At that time it was six hosts, among them Mozilla’s security-data and add-on services, plus Hune’s update check.</li>
              <li><strong>Removed from the stock runtime.</strong> Google’s favicon service, Floorp’s notification and release-note feeds, Safe Browsing and geolocation lookups and prefetching.</li>
            </ul>
            <p className="d-src">
              Source: <a href={g('gecko/hune/prefs/hune.js')}>hune/prefs/hune.js</a>,{' '}
              <a href={g('gecko/docs/connections.md')}>docs/connections.md</a>, <a href={`${repo}/blob/main/AGENTS.md`}>AGENTS.md</a>.
            </p>
          </div>
        </section>

        <section id="light" className="c-block d-sec">
          <h2 className="c-h">How it stays light</h2>
          <div className="d-prose">
            <p>Hune changes a few things so the browser uses less memory and processor time. Process-per-site isolation (Fission) stays on: it is a security boundary.</p>
            <ul className="c-list">
              <li><strong>Sessions restore the active tab only.</strong> Other tabs load when clicked, pinned ones included.</li>
              <li><strong>Sleeping tabs.</strong> Tabs unused for 30 minutes are discarded while the whole browser holds more than 1.5 GB, keeping history, scroll position and form data. Under low system memory Firefox’s own unloading starts earlier. Sites can be kept awake from settings.</li>
              <li><strong>One spare process.</strong> A single content process waits in the background instead of three, so the first page of a session starts in it.</li>
              <li><strong>Idle reclaim.</strong> After 5 minutes of user idle and above 600 MB, Hune asks Gecko to minimise memory.</li>
              <li><strong>Fewer writes.</strong> Session state is written every 60 seconds instead of 15, and no hidden new tab page is kept ready.</li>
              <li><strong>Hidden tabs</strong> are throttled by Gecko already; Hune does not change that.</li>
            </ul>
            <p>No performance claim is made without a measurement. The figures so far are on the <a href="/compare">compare page</a>.</p>
            <p className="d-src">Source: <a href={g('gecko/docs/light.md')}>docs/light.md</a>, which gives the Firefox default, Hune’s value and the source of each preference.</p>
          </div>
        </section>

        <section id="import" className="c-block d-sec">
          <h2 className="c-h">Import</h2>
          <div className="d-prose">
            <p>
              Switching should cost nothing. Hune imports once from Firefox (bookmarks, history, cookies, passwords,
              open tabs) and from Chromium browsers (bookmarks and history, with passwords through a CSV export). No sync
              service is planned for now.
            </p>
            <p>
              Import code handles secrets, so the rules are fixed: they stay on the device, are never logged, are wiped
              from memory after use, and any temporary copy is deleted. Nothing taken from a real profile is ever committed,
              not even as a test fixture.
            </p>
            <p className="d-src">Source: <a href={`${repo}/blob/main/AGENTS.md`}>AGENTS.md</a>, Product scope and Working rules.</p>
          </div>
        </section>

        <section id="updates" className="c-block d-sec">
          <h2 className="c-h">Updates</h2>
          <div className="d-prose">
            <p>Firefox’s own updater is off. Hune checks for a release itself, once at each launch.</p>
            <ul className="c-list">
              <li><strong>Signed manifest.</strong> Each release comes with <code>hune-release.json</code>: version, date, file names, sizes, SHA-256 of the zip, the installer and every file, and an Ed25519 signature over all of it. The public key is in the repository.</li>
              <li><strong>Checks before install.</strong> A bad signature or a wrong SHA-256 is refused. A manifest signed earlier than one already seen is refused too, so an old one cannot be served again.</li>
              <li><strong>Only what changed.</strong> With an update server set, only changed files are downloaded, checked, and swapped at restart, then rolled back if it fails. A full zip is used when too many files changed.</li>
              <li><strong>Installer.</strong> Per user by default, no administrator rights, and the profile is kept on upgrade and uninstall.</li>
            </ul>
            <p>The release tooling is written and tested; no release has been made yet.</p>
            <p className="d-src">Source: <a href={g('gecko/docs/releases.md')}>docs/releases.md</a>, <a href={g('gecko/docs/upstream.md')}>docs/upstream.md</a> for how Floorp and Firefox security releases are tracked.</p>
          </div>
        </section>

        <section id="testing" className="c-block d-sec">
          <h2 className="c-h">Testing</h2>
          <div className="d-prose">
            <p>
              Before any commit, <code>deno run -A hune/check.ts</code> and <code>deno task test:host</code> must pass.
              Beyond that, an <strong>autotest</strong> installs a build in a folder of its own on a real Windows PC and
              opens it for real, with a window. It runs the QA checks, goes through every menu and Hune’s pages, runs
              seeded random bursts of actions (a “monkey”) that look for crashes, hangs, console errors, layout problems and
              retained memory, tests import on copies of real profiles, and compares Hune with Zen or Firefox.
            </p>
            <p>
              It needs no administrator rights, removes everything it made, and its report holds counts and categories only:
              no URL, title, cookie or password. What stays a human test: how it looks and feels, native drag and drop,
              real accounts, DRM and the installer’s own screens.
            </p>
            <p className="d-src">Source: <a href={g('gecko/docs/autotest.md')}>docs/autotest.md</a>.</p>
          </div>
        </section>

        <section id="build" className="c-block d-sec">
          <h2 className="c-h">Build it yourself</h2>
          <div className="d-prose">
            <p>Windows 10 or 11 on x86_64 is the main platform. You need Deno 2.9 and Git; the first build takes 2 to 5 minutes and about 2 GB of disk. Nothing is compiled: the build downloads the locked runtime, builds the interface with Deno and Vite, and applies Hune’s branding, preferences, policies and theme.</p>
            <pre className="d-code"><code>{`cd gecko
deno install
deno run -A hune/package.ts --target windows`}</code></pre>
            <p>This writes a portable zip and an unpacked <code>hune.exe</code>. Its profile is in <code>%APPDATA%\Hune</code>, never in Floorp’s folder. The installer needs Inno Setup 6.7. Linux x86_64 builds too; macOS is not set up.</p>
            <p className="d-src">Source: <a href={`${repo}/blob/main/docs/building.md`}>docs/building.md</a>.</p>
          </div>
        </section>

        <section id="project" className="c-block d-sec">
          <h2 className="c-h">Licence and issues</h2>
          <div className="d-prose">
            <p>Hune is released under the Mozilla Public License 2.0: anyone can use, change and remake it. The code is on <a href={repo}>GitHub</a>.</p>
            <p>To report a problem or suggest something, <a href={`${repo}/issues`}>open an issue</a>. Code, comments, commits and documentation are in English.</p>
            <p className="d-src">Source: <a href={`${repo}/blob/main/LICENSE`}>LICENSE</a>.</p>
          </div>
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
