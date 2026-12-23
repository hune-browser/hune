import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { WindScene } from '../../components/pages/WindScene';
import { repo } from '../../components/links';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../pages.css';
import '../docs/docs.css';
import './privacy.css';

const title = 'Hune privacy policy | Hune';
const description = 'What Hune sends, what it does not, what this website collects and what the downloads server logs, in plain words.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/privacy' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/privacy', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const connections = `${repo}/blob/v1.0.3/gecko/docs/connections.md`;

// The drawing: what stays, then every connection of the two lists below, [what, who]
const views = [
  { name: 'Stays with you', text: 'Never sent to us. No account, no sync service, no telemetry.', links: ['Bookmarks', 'History', 'Passwords', 'Settings', 'Open tabs'] },
  { name: 'On its own', text: 'What Hune connects to while you do nothing.', links: [['Updates', 'Hune'], ['Security lists', 'Mozilla'], ['Notifications', 'Mozilla'], ['Video codec', 'Mozilla, Cisco'], ['Extension updates', 'Mozilla'], ['Bookmark icons', 'The sites you saved']] },
  { name: 'When you ask', text: 'Off, or waiting for your click.', links: [['Ad blocker', 'Mozilla’s add-ons'], ['Translation', 'Mozilla'], ['Report a problem', 'Hune, then GitHub'], ['Weather', 'Open-Meteo'], ['Search suggestions', 'Your search engine']] },
];

const alone = [
  ['Updates', <>One request at each launch to <code>dl.hunebrowser.app</code>, for the signed list of releases. If there is a newer version, Hune downloads the files that changed. The address and the user agent are sent: no cookie, no identifier, nothing about you. Off: <code>hune.update.enabled</code>.</>],
  ['Security lists', <>At start and every 24 hours, from <code>firefox.settings.services.mozilla.com</code>: revoked certificates, blocked add-ons, search engine settings. Better left on.</>],
  ['Notifications', <>A connection to <code>push.services.mozilla.com</code>, for the sites you allow to notify you. No content is sent until a site subscribes. Off: <code>dom.push.connection.enabled</code>.</>],
  ['Video codec', <>A daily check at <code>aus5.mozilla.org</code> and one download from <code>ciscobinary.openh264.org</code>, for H.264 in video calls. Off: <code>media.gmp-manager.updateEnabled</code>.</>],
  ['Extension updates', <>Once a day, <code>addons.mozilla.org</code> and its version-check hosts, for the security fixes of what you installed. Off: <code>extensions.update.enabled</code>.</>],
  ['Bookmark icons', <>For a bookmark that has no icon yet, Hune asks the site itself for it: its home page and its icon, over HTTPS, without cookies, at most once a day and 200 sites. Never for the sites that are only in your history. Off: <code>hune.favicons.auto</code>.</>],
];

const asked = [
  ['Ad blocker', <>uBlock Origin is offered at the end of the welcome tour, ticked, and is a switch in Settings. If you keep it, it comes from addons.mozilla.org, then updates its own filter lists.</>],
  ['Translation', 'The first time for a pair of languages, the engine and the model come from Mozilla. The text of the page is translated on your device and never leaves it.'],
  ['Weather', 'Off. If you turn it on and type a city, its name, then its position, go to open-meteo.com. No key, no cookie.'],
  ['Search suggestions', 'Off. Turned on, what you type in the address bar goes to your search engine.'],
  ['DNS over HTTPS', 'Off. The provider is your choice.'],
  ['DRM', 'Off. If you turn it on, Google’s Widevine module is downloaded.'],
  ['Safe Browsing', 'Off, because it is Google’s service. So Hune does not warn about known dangerous sites by itself; uBlock Origin’s lists cover part of it.'],
];

const Facts = ({ rows }) => <dl className="d-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export default function Privacy() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />

      <main className="m-wrap d-page">
        <header className="p-head">
          <h1 className="m-title">What leaves, what stays</h1>
          <p className="m-lede">Hune&rsquo;s privacy policy, for the browser and this website. Updated 22 December 2026, for Hune 1.0.3.</p>
        </header>

        <WindScene views={views} />

        <section id="browser" className="p-sec p-two pv-sec" aria-labelledby="b-h">
          <h2 className="p-h" id="b-h">The browser</h2>
          <p className="d-lead">
            Data reporting, telemetry, studies, crash reports and sponsored content are off. Your bookmarks, history, passwords and settings stay on your device. Hune has no account and no sync service.
          </p>
        </section>

        <section id="connections" className="p-sec p-two pv-sec" aria-labelledby="c-h">
          <h2 className="p-h" id="c-h">On its own</h2>
          <div>
            <Facts rows={alone} />
            <p className="p-p">The switches are in <code>hune://config</code>. The full list, with the reason for each, is in the repository: <a href={connections}>connections.md</a>. It was measured on a new profile left idle on 2 December 2026, then completed from the code.</p>
          </div>
        </section>

        <section id="on-request" className="p-sec p-two pv-sec" aria-labelledby="r-h">
          <h2 className="p-h" id="r-h">When you ask</h2>
          <div>
            <Facts rows={asked} />
            <details className="p-fold">
              <summary>Report a problem</summary>
              <div id="report">
                <p className="p-p">Nothing is sent before you press <em>Send</em>. Then your report goes to <code>report.hunebrowser.app</code>, a Cloudflare Worker, and becomes a public issue on GitHub, usually within a few minutes.</p>
                <p className="p-p"><strong>What is in it:</strong> the title, category and description, and, if you give them, a pseudo, a contact and a screenshot. With <em>Send my information</em> ticked, which it is by default: the version of Hune, the version, build and type of your system, the date, the number of processors, the graphics card, the screen size and scale, and the active add-ons.</p>
                <p className="p-p"><strong>What the public sees:</strong> all of the above. Leave the pseudo and contact empty to stay anonymous, and untick the box to send no technical details.</p>
                <p className="p-p"><strong>How long it is kept:</strong> the report, until the issue is open. The screenshot, 30 days on our side; copies kept by GitHub or others may remain. To limit abuse, a scrambled form of your IP address (a salted hash), never the address, for 2 days.</p>
              </div>
            </details>
          </div>
        </section>

        <section id="website" className="p-sec p-two pv-sec" aria-labelledby="w-h">
          <h2 className="p-h" id="w-h">This website</h2>
          <div>
            <Facts rows={[
              ['hunebrowser.app', 'No analytics, no tracking scripts, no advertising. Cloudflare serves it and handles the requests, like any web host. Your choice of day or night is kept in your browser.'],
              [<span key="d" id="downloads">The downloads server</span>, <><code>dl.hunebrowser.app</code>, on Cloudflare R2, keeps standard access logs, as any web server does.</>],
              [<span key="s" id="signing">Code signing</span>, 'The installer is not signed yet. Whatever service signs it later receives the build, never user data.'],
              [<span key="c" id="contact">Questions</span>, <>Open an issue on <a href={`${repo}/issues`}>GitHub</a>, or write to <a href="mailto:hello@hunebrowser.app">hello@hunebrowser.app</a>.</>],
            ]} />
          </div>
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
