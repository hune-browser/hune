import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { AppleIcon, LinuxIcon, WindowsIcon } from '../../components/OsIcons';
import { repo } from '../../components/links';
import releases from '../../content/releases.json';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../compare/compare.css';
import '../docs/docs.css';

const title = 'Download Hune | Hune';
const description = 'Download Hune for Windows 10 and 11: the installer, the portable zip, how to check the SHA-256 and what to expect from SmartScreen while builds are unsigned.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/download' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/download', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const setup = 'https://dl.hunebrowser.app/Hune-setup.exe';
const portable = 'https://dl.hunebrowser.app/Hune-portable.zip';

export default function DownloadPage() {
  return (
    <div className="m-sheet r-page" id="top">
      <Nav home={false} />

      <main className="m-wrap c-page d-page">
        <header className="r-head">
          <p className="m-kicker">Download</p>
          <h1 className="m-title">Download Hune</h1>
          <p className="m-lede">
            Hune {releases[0].version} for Windows. Free and open source.
          </p>
          <p style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 10px', alignItems: 'center', margin: '8px 0 0' }}>
            <a className="btn" href={setup} aria-label="Download the Hune installer for Windows"><WindowsIcon />Download the installer</a>
            <span className="btn btn-soft btn-disabled" role="link" aria-disabled="true" aria-label="Download Hune for macOS (coming soon)" title="Coming soon"><AppleIcon />macOS</span>
            <span className="btn btn-soft btn-disabled" role="link" aria-disabled="true" aria-label="Download Hune for Linux (coming soon)" title="Coming soon"><LinuxIcon />Linux</span>
            <a style={{ marginLeft: '10px' }} href={portable}>or the portable zip</a>
          </p>
          <p className="d-meta">
            <span>Windows 10 and 11, x86_64</span>
            <a href={`${repo}/releases`}>All releases on GitHub</a>
          </p>
        </header>

        <div className="d-main" style={{ marginTop: 'clamp(40px, 6vw, 72px)' }}>
          <section id="trust" className="d-sec">
            <h2>Can I trust it?</h2>
            <div className="d-prose">
              <p>
                A browser holds your passwords and your extensions, so the question is fair. What can be checked, and where:
              </p>
              <ul className="c-list">
                <li>
                  <strong>Your data stays on your device.</strong> Passwords, bookmarks, history and settings are not sent
                  to us. Hune has no account and no sync service. What it does connect to is listed in the{' '}
                  <a href="/privacy">privacy policy</a>.
                </li>
                <li>
                  <strong>The engine is not ours.</strong> Hune is built on Gecko, Firefox&rsquo;s engine, through Floorp, a
                  Firefox fork. We did not write a browser engine; we changed the interface, the pages and the privacy defaults.
                </li>
                <li>
                  <strong>The code is public.</strong> It is on <a href={repo}>GitHub</a> under the Mozilla Public License 2.0,
                  so anyone can read what the installer contains and what Hune does.
                </li>
                <li>
                  <strong>No extension is installed without you.</strong> The welcome tour offers uBlock Origin, from
                  addons.mozilla.org, ticked by default; untick it and nothing is installed.
                </li>
                <li>
                  <strong>The installer is not signed yet.</strong> Windows will warn you (<a href="#smartscreen">what it shows</a>).
                  You can <a href="#checksum">check the file&rsquo;s SHA-256</a> against the one on the release, and updates
                  come from a <a href="#updates">signed list</a> Hune verifies before installing anything.
                </li>
              </ul>
            </div>
          </section>

          <section id="requirements" className="d-sec">
            <h2>System requirements</h2>
            <div className="d-prose">
              <ul className="c-list">
                <li>Windows 10 or Windows 11, 64-bit (x86_64).</li>
                <li>Windows is the only platform for now.</li>
              </ul>
            </div>
          </section>

          <section id="checksum" className="d-sec">
            <h2>Check the download</h2>
            <div className="d-prose">
              <p>
                Each release publishes the SHA-256 of its files in a file named <code>SHA256SUMS</code>, on the{' '}
                <a href={`${repo}/releases`}>release page</a>. To check the installer, open PowerShell in the folder where
                you saved it and run:
              </p>
              <p><code>(Get-FileHash .\Hune-setup.exe).Hash</code></p>
              <p>The result must match the line for that file in <code>SHA256SUMS</code>.</p>
            </div>
          </section>

          <section id="smartscreen" className="d-sec">
            <h2>Windows SmartScreen</h2>
            <div className="d-prose">
              <p>
                Hune is not code-signed yet, so Windows SmartScreen shows &ldquo;Windows protected your PC&rdquo; when you open
                the installer. Choose <strong>More info</strong>, then <strong>Run anyway</strong>. This stays true until
                the first signed release; check the file&rsquo;s SHA-256 as above if you want to be sure of what you run.
              </p>
            </div>
          </section>

          <section id="signing" className="d-sec">
            <h2>Code signing</h2>
            <div className="d-prose">
              <p>
                Hune&rsquo;s Windows installer is not code-signed yet, so Windows SmartScreen warns on first run (see above).
                Hune applied to the SignPath Foundation&rsquo;s free programme for open source projects; the application was not
                accepted for now, because the project is still too recent to show the public visibility the programme
                requires. Another way to sign the installer is being looked at. Until then, the SHA-256 check above is the way
                to be sure of the file you run.
              </p>
              <p>Author, reviewer and approver: Thomas Devulder.</p>
              <p>What Hune sends and receives is described in the <a href="/privacy">privacy policy</a>.</p>
            </div>
          </section>

          <section id="updates" className="d-sec">
            <h2>Updates</h2>
            <div className="d-prose">
              <p>
                At each launch, Hune checks <code>dl.hunebrowser.app</code> for a newer version. The list of releases it
                reads is signed, and Hune verifies the signature and the files&rsquo; SHA-256 before anything is shown or installed.
                The check can be turned off in <code>hune://config</code> with{' '}
                <code>hune.update.enabled</code>. Details are in the{' '}
                <a href="/docs#updates">docs</a>.
              </p>
            </div>
          </section>
        </div>
      </main>

      <Footer home={false} />
    </div>
  );
}
