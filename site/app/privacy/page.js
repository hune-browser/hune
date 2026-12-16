import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { repo } from '../../components/links';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import '../docs/docs.css';

const title = 'Hune privacy policy | Hune';
const description = 'What Hune sends, what it does not, what this website collects and what the downloads server logs, in plain words.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/privacy' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/privacy', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const connections = `${repo}/blob/main/gecko/docs/connections.md`;

export default function Privacy() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page d-page">
        <header className="r-head">
          <p className="m-kicker">Privacy</p>
          <h1 className="m-title">Privacy.</h1>
          <p className="m-lede">
            Hune sends no telemetry and no data about you to us. This page says what it does connect to, and what the
            website and the downloads server record.
          </p>
          <p className="d-meta"><span>Last updated 2026-12-16</span></p>
        </header>

        <div className="d-main" style={{ marginTop: 'clamp(40px, 6vw, 72px)' }}>
          <section id="browser" className="d-sec">
            <h2>The browser</h2>
            <div className="d-prose">
              <p>
                Data reporting, telemetry pings, studies and experiments, crash report submission and sponsored new-tab
                content are off. Your bookmarks, history, passwords and settings stay on your device. Hune has no account
                and no sync service.
              </p>
              <p>
                Hune&rsquo;s own connections are listed, with why each exists and how to turn it off, in the repository:{' '}
                <a href={connections}>docs/connections.md</a>. The list was measured on a fresh profile left idle; the
                repository is the reference if it changes.
              </p>
            </div>
          </section>

          <section id="connections" className="d-sec">
            <h2>What Hune connects to on its own</h2>
            <div className="d-prose">
              <ul className="c-list">
                <li><strong>Update check, <code>dl.hunebrowser.app</code>.</strong> One request at each launch, in a build that carries a release key, for the signed release manifest. When it names a newer version, Hune downloads the changed files from the same server. It sends the address and the user agent: no cookie, no identifier, nothing about you or your profile. Turn it off with <code>hune.update.enabled</code> in <code>hune://config</code>.</li>
                <li><strong>Mozilla&rsquo;s security data, <code>firefox.settings.services.mozilla.com</code>.</strong> At start and every 24 hours: certificate revocation, add-on blocklists, intermediate certificates and search engine configuration.</li>
                <li><strong>Push, <code>push.services.mozilla.com</code>.</strong> A connection for web push notifications. No content is sent until a site subscribes.</li>
                <li><strong>Media codec, <code>aus5.mozilla.org</code> and <code>ciscobinary.openh264.org</code>.</strong> A daily check for the OpenH264 codec and its one-time download, for H.264 in video calls. DRM (Widevine) is off and is not downloaded.</li>
                <li><strong>Add-on updates, <code>addons.mozilla.org</code> and its version-check hosts.</strong> Once a day, for the security fixes of the add-ons you installed.</li>
              </ul>
              <p>
                Each of these has a switch in <code>hune://config</code>, listed in the repository document above.
              </p>
            </div>
          </section>

          <section id="on-request" className="d-sec">
            <h2>Only when you ask</h2>
            <div className="d-prose">
              <ul className="c-list">
                <li><strong>uBlock Origin.</strong> Offered, and ticked by default, at the end of the welcome tour; it is also a switch in Settings. When kept, Hune fetches it from addons.mozilla.org. uBlock Origin then updates its own filter lists from the hosts its settings choose.</li>
                <li><strong>Translation.</strong> The first translation of a language pair downloads the engine and model once from Mozilla. The page text is translated on your device and never leaves it.</li>
                <li><strong>Report a problem.</strong> From Hune&rsquo;s menu, only when you press <em>Send</em>. The title, category, description, optional pseudo and contact, optional screenshot and, if <em>Send my information</em> is left ticked, the Hune version, system version/build/architecture, date, CPU count, GPU description, screen size and scale and active add-ons go to <code>report.hunebrowser.app</code>, a Cloudflare Worker that keeps them until they are published as a public GitHub issue by the <code>hune-reports</code> GitHub App (usually within a few minutes). The public issue shows the pseudo (or anonymous), the contact if given, the description, screenshot and the technical details sent, and the screenshot is served from the Worker to display it in the issue. Untick the box to send no technical details; leave pseudo and contact empty to stay anonymous. Nothing is sent in the background.</li>
                <li><strong>Weather on the new tab page.</strong> Off. If you turn it on and type a city, the city name and then its coordinates are sent to open-meteo.com. No key, no cookie.</li>
                <li><strong>Search suggestions.</strong> Off. Turning them on sends what you type in the address bar to your search engine.</li>
                <li><strong>DNS over HTTPS.</strong> Off. The provider is your choice.</li>
                <li><strong>Safe Browsing.</strong> Off, because it is Google&rsquo;s service.</li>
              </ul>
            </div>
          </section>

          <section id="website" className="d-sec">
            <h2>This website</h2>
            <div className="d-prose">
              <p>
                hunebrowser.app has no analytics, no tracking scripts and no advertising. It is served by Cloudflare, which
                handles the requests like any web host.
              </p>
            </div>
          </section>

          <section id="downloads" className="d-sec">
            <h2>The downloads server</h2>
            <div className="d-prose">
              <p>
                Downloads and updates come from <code>dl.hunebrowser.app</code>, on Cloudflare R2. It keeps standard access
                logs, as any web server does.
              </p>
            </div>
          </section>

          <section id="signing" className="d-sec">
            <h2>Code signing</h2>
            <div className="d-prose">
              <p>
                Hune&rsquo;s installer is not code-signed yet. Whatever service signs it later receives only the build
                artifacts, never user data.
              </p>
            </div>
          </section>

          <section id="contact" className="d-sec">
            <h2>Contact</h2>
            <div className="d-prose">
              <p>
                Questions or corrections: open an issue on <a href={`${repo}/issues`}>GitHub</a>. The technical side is in
                the <a href="/docs#privacy">docs</a>.
              </p>
            </div>
          </section>
        </div>
      </main>

      <Footer home={false} />
    </div>
  );
}
