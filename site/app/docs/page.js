import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { DocsNav } from '../../components/DocsNav';
import { LayersScene } from '../../components/pages/LayersScene';
import { Shortcuts } from '../../components/pages/Shortcuts';
import { CopyLine } from '../../components/pages/Copy';
import { repo } from '../../components/links';
import { builtOn } from '../../content/site';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../pages.css';
import './docs.css';

const title = 'Hune docs: spaces, shortcuts, import, privacy and how it is built | Hune';
const description = 'How to use Hune and how it works: spaces and tabs, shortcuts, import, extensions, updates, privacy, and how it is built and tested, with links to the code.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/docs' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/docs', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

// Every statement was checked against this tag, and every link points at it, so it still shows what the page describes later.
const PIN = 'v1.0.5';
const g = (path) => `${repo}/blob/${PIN}/${path}`;
const EDIT = `${repo}/edit/site/site/app/docs/page.js`;

const toc = [
  ['Use it', [['interface', 'Tabs and spaces'], ['shortcuts', 'Shortcuts'], ['import', 'Import'], ['extensions', 'Extensions and mods'], ['updates', 'Updates']]],
  ['Trust it', [['privacy', 'Privacy'], ['performance', 'Lightness']]],
  ['Understand it', [['architecture', 'What it is made of'], ['layer', 'Hune’s own layer'], ['testing', 'Testing']]],
  ['Take part', [['building', 'Build it'], ['contributing', 'Contribute'], ['licence', 'Licence']]],
];

const layers = [
  { name: `Firefox ${builtOn.firefox}`, text: 'The engine, Gecko, prebuilt by Floorp. Hune never compiles it: the file is pinned by its SHA-256.' },
  { name: `Floorp ${builtOn.floorp}`, text: 'A Firefox fork. Its interface code is the ground Hune builds on, edited as little as possible.' },
  { name: 'Hune', text: 'The look, the pages, spaces, the privacy defaults, and the updates.' },
];

const prefs = [
  ['Telemetry points at nowhere, so even a missed switch has nothing to send to.', 'pref("toolkit.telemetry.server", "data:,");'],
  ['Strict tracking protection from the first page, cookies kept apart per site.', 'pref("browser.contentblocking.category", "strict");\npref("network.cookie.cookieBehavior", 5);'],
  ['Sites load over HTTPS only.', 'pref("dom.security.https_only_mode", true);'],
  ['DRM is off until you turn it on.', 'pref("media.eme.enabled", false);'],
  ['Tabs unused for 30 minutes go to sleep.', 'pref("hune.tabs.autoUnload",\n  \'{"enabled":true,"minInactiveMinutes":30,"excludePatterns":[]}\');'],
];

function Sec({ id, title: h, lead, children, src }) {
  return (
    <section id={id} className="d-sec" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{h}</h2>
      {lead && <p className="d-lead">{lead}</p>}
      {children}
      {src && <p className="d-src">In the code: {src.map(([name, path], i) => <span key={path}>{i > 0 && ', '}<a href={g(path)}>{name}</a></span>)}</p>}
    </section>
  );
}

const Facts = ({ rows }) => (
  <dl className="d-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
);

const Fold = ({ title: h, children }) => <details className="p-fold"><summary>{h}</summary><div>{children}</div></details>;

export default function Docs() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />

      <main className="m-wrap d-page">
        <header className="p-head">
          <h1 className="m-title">How Hune works</h1>
          <p className="m-lede">For Hune {PIN.slice(1)}. How to use it first, then what is under it, with a link to the code each time.</p>
        </header>

        <div className="d-layout">
          <DocsNav groups={toc} />

          <div className="d-main">
            <Sec id="interface" title="Tabs and spaces" lead="Your tabs run down the side. Spaces keep the parts of your day apart."
              src={[['shortcuts.md', 'gecko/docs/shortcuts.md'], ['hune-spaces', 'gecko/browser-features/chrome/common/hune-spaces/index.ts']]}>
              <Facts rows={[
                ['Spaces', 'A set of tabs with its own colour and icon, at the bottom of the sidebar. A new space gets its own cookies, so its own sign-ins; you choose when you create it.'],
                ['Folders', 'Drag a tab onto another to make one. A folded folder can put its tabs to sleep.'],
                ['Compact mode', <><kbd>Ctrl</kbd> <kbd>B</kbd> hides the tabs, the top bar, or both. They come back at the edge of the window.</>],
                ['Split view', 'Drag a tab onto the page to put two to four pages side by side.'],
                ['Glance', <><kbd>Alt</kbd> and a click open a link in a card over the page.</>],
                ['Command palette', <><kbd>Ctrl</kbd> <kbd>K</kbd> finds an open tab, a page you visited, a bookmark or a command.</>],
              ]} />
            </Sec>

            <Sec id="shortcuts" title="Shortcuts" lead={<>Firefox&rsquo;s, plus a few of Hune&rsquo;s own, marked with a dot. A page that uses a key itself keeps it.</>}
              src={[['the full list', 'gecko/docs/shortcuts.md']]}>
              <Shortcuts />
            </Sec>

            <Sec id="import" title="Import" lead="Once, from the browser you leave. In the welcome tour, or later in Settings."
              src={[['import.js', 'gecko/hune/chrome/pages/import.js'], ['arc-import.md', 'gecko/docs/arc-import.md'], ['qa.ts', 'gecko/hune/qa.ts']]}>
              <Facts rows={[
                ['Firefox', 'Bookmarks, history, cookies, passwords and open tabs. Tab groups come in as folders.'],
                ['Zen', 'The same, with its spaces, pinned tabs and folders. Experimental.'],
                ['Arc', 'History, spaces, pinned tabs, favourites and folders. Experimental: check the result before you remove Arc.'],
                ['Chromium browsers', 'Bookmarks and history. Passwords come through the CSV file your browser can export. Cookies cannot come, so you sign in again.'],
              ]} />
              <p className="p-p">What is read stays on the device: never logged, wiped from memory after use, temporary copies deleted.</p>
            </Sec>

            <Sec id="extensions" title="Extensions and mods" lead="Firefox’s extensions run as they are."
              src={[['extensions.js', 'gecko/hune/chrome/pages/extensions.js'], ['hune-mods', 'gecko/browser-features/chrome/common/hune-mods/index.ts']]}>
              <Facts rows={[
                ['Extensions', 'From addons.mozilla.org. The Extensions page lists and manages them.'],
                ['Mods', 'CSS files that change Hune’s interface or the sites you visit. They have their own tab on the Extensions page, and live in a folder of your profile.'],
              ]} />
            </Sec>

            <Sec id="updates" title="Updates" lead="One question to the server at each launch. A small card says when a version is out, and Hune asks before downloading it."
              src={[['releases.md', 'gecko/docs/releases.md']]}>
              <Facts rows={[
                ['What is downloaded', 'The files that changed, not the whole browser.'],
                ['What is checked', 'The signature of the release list and the SHA-256 of every file. A bad one is refused, and so is an old list served again.'],
                ['If it fails', 'The folder you had is put back.'],
                ['Installed for all users', 'Hune cannot replace itself there: it points to the new installer.'],
                ['To turn it off', <><code>hune.update.enabled</code> to false in <code>hune://config</code>.</>],
              ]} />
              <Fold title="How a release is signed">
                <p className="p-p">Each release carries <code>hune-release.json</code>: the version, the date, and the name, size and SHA-256 of each file, with an Ed25519 signature over all of it. The public key is built into Hune. The private key is only in the release environment of the repository.</p>
                <p className="p-p">A release can go to a share of the installs first. Each install draws its number once, and never sends it.</p>
              </Fold>
            </Sec>

            <Sec id="privacy" title="Privacy" lead={<>Trackers are blocked and telemetry is off before the first page. The plain version is the <a href="/privacy">privacy page</a>.</>}
              src={[['hune.js', 'gecko/hune/prefs/hune.js'], ['policies.json', 'gecko/hune/policies/policies.json'], ['connections.md', 'gecko/docs/connections.md']]}>
              <Facts rows={[
                ['Tracking', 'Strict protection: trackers, social and email trackers, fingerprinting. Cookies kept apart per site, tracking parts of addresses removed, Global Privacy Control on.'],
                ['Ads', 'uBlock Origin, offered in the welcome tour, ticked. It is also a switch in Settings.'],
                ['Telemetry', 'None. No studies, no crash reports sent, no sponsored content.'],
                ['DRM', 'Off, and not downloaded until you turn it on.'],
                ['Translation', 'On your device. Only the language model is downloaded, once per pair.'],
              ]} />
              <Fold title="Five of the settings behind this">
                <p className="p-p">They are defaults, not locks: you can change each one. All of them, with their reasons, are in <a href={g('gecko/hune/prefs/hune.js')}>hune.js</a>.</p>
                {prefs.map(([why, code]) => <div key={code} className="d-pref"><p className="p-p">{why}</p><pre className="d-code"><code>{code}</code></pre></div>)}
              </Fold>
            </Sec>

            <Sec id="performance" title="Lightness" lead={<>A tab you do not use should cost nothing. The measured figures, good and bad, are on the <a href="/compare">compare page</a>.</>}
              src={[['light.md', 'gecko/docs/light.md'], ['hune-tabs/sleep.ts', 'gecko/browser-features/chrome/common/hune-tabs/sleep.ts']]}>
              <Facts rows={[
                ['Sleeping tabs', 'After 30 minutes unused, or the delay you set. History, scroll and form text are kept. Pinned tabs, and the tabs, folders and sites you choose, never sleep.'],
                ['Start', 'Only the tab in front loads. The others wait until you open them.'],
                ['Idle', 'After five minutes away and above 600 MB, Hune asks the engine to give memory back.'],
                ['One process per site', 'Kept on. It costs memory, but it is a security wall.'],
              ]} />
            </Sec>

            <Sec id="architecture" title="What it is made of" lead="Three layers. Only the top one is ours."
              src={[['upstream.md', 'gecko/docs/upstream.md'], ['AGENTS.md', 'AGENTS.md']]}>
              <LayersScene layers={layers} />
              <p className="p-p">Hune began on Servo, an engine in Rust. It moved because Servo could not yet play adaptive video, hold calls or play DRM. Nothing from Google or Microsoft is used as an engine.</p>
            </Sec>

            <Sec id="layer" title="Hune’s own layer" lead="Two places in the repository hold everything that is Hune’s."
              src={[['TOUCHED.md', 'gecko/hune/TOUCHED.md'], ['hub.md', 'gecko/docs/hub.md']]}>
              <Facts rows={[
                [<code key="a">gecko/hune/</code>, 'The brand, the settings and policies, the theme, the pages (new tab, welcome, settings, history and the rest), and the scripts that package and test.'],
                [<code key="b">hune-*</code>, 'Fifteen feature folders next to Floorp’s: spaces, tabs, split, glance, theme, zoom and others.'],
                [<code key="c">TOUCHED.md</code>, 'The list of Floorp’s files that Hune had to edit.'],
              ]} />
            </Sec>

            <Sec id="testing" title="Testing" lead="A packaged Hune is started and used by a script before anything ships."
              src={[['qa.ts', 'gecko/hune/qa.ts'], ['autotest.md', 'gecko/docs/autotest.md'], ['ci-rules.md', 'gecko/docs/ci-rules.md']]}>
              <Facts rows={[
                ['On every change', 'Format, types and unit tests, then the checks that the change can affect, on Windows.'],
                ['On a real window', 'Hune’s pages in every language, by day and by night; spaces, split view, import, updates; the connections made at rest.'],
                ['By hand', 'How it looks and feels, real accounts, DRM, sound and video.'],
              ]} />
            </Sec>

            <Sec id="building" title="Build it" lead="Two to five minutes the first time, about 2 GB of disk. You need Git and Deno 2.9, on Windows 10 or 11."
              src={[['building.md', 'docs/building.md']]}>
              <div className="d-cmds">
                <CopyLine code="cd gecko; deno install" />
                <CopyLine code="deno run -A hune/package.ts --target windows" />
              </div>
              <p className="p-p">This writes a portable zip and a <code>hune.exe</code> ready to run in <code>gecko/_dist/hune-package</code>. Linux builds too, for development; macOS is not set up.</p>
            </Sec>

            <Sec id="contributing" title="Contribute" lead={<>Start with an <a href={`${repo}/issues`}>issue</a>: a problem, an idea, a question.</>}
              src={[['CONTRIBUTING.md', 'CONTRIBUTING.md'], ['SECURITY.md', 'SECURITY.md']]}>
              <Facts rows={[
                ['From Hune itself', 'Report a problem, in the menu, needs no GitHub account.'],
                ['A security problem', <>Not in a public issue: use the private report described in <a href={g('SECURITY.md')}>SECURITY.md</a>.</>],
                ['Code', <>Read <a href={g('CONTRIBUTING.md')}>CONTRIBUTING.md</a> first. Code, comments and commits are in English.</>],
              ]} />
            </Sec>

            <Sec id="licence" title="Licence" lead="Mozilla Public License 2.0: anyone can use, change and remake Hune."
              src={[['LICENSE', 'LICENSE'], ['what others wrote', 'THIRD-PARTY-NOTICES.md']]} />

            <p className="p-fine d-foot">Checked against {PIN}. A mistake? <a href={EDIT} rel="noopener noreferrer">Edit this page on GitHub</a>.</p>
          </div>
        </div>
      </main>

      <Footer home={false} />
    </div>
  );
}
