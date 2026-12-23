import { Nav } from '../../components/Nav';
import { Footer } from '../../components/sections/Footer';
import { WindowsIcon } from '../../components/OsIcons';
import { InstallScene } from '../../components/pages/InstallScene';
import { Icon } from '../../components/pages/Icon';
import { CopyLine } from '../../components/pages/Copy';
import { repo } from '../../components/links';
import releases from '../../content/releases.json';
import '../sections.css';
import '../roadmap/roadmap.css';
import '../pages.css';
import './download.css';

const title = 'Download Hune for Windows | Hune';
const description = 'Download Hune for Windows 10 and 11: the installer or the portable zip, what Windows shows when you open it, and how to check the file.';

export const metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/download' },
  openGraph: { type: 'website', siteName: 'Hune', title, description, url: '/download', locale: 'en', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Hune, a calm, private browser' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/twitter-image'] },
};

const setup = 'https://dl.hunebrowser.app/Hune-setup.exe';
const portable = 'https://dl.hunebrowser.app/Hune-portable.zip';
const { version } = releases[0];
const sums = `${repo}/releases/download/v${version}/SHA256SUMS`;

const trust = [
  ['device', 'Your data stays with you', <>Passwords, bookmarks, history and settings are not sent to us. No account, no sync service. What Hune does connect to is in the <a href="/privacy">privacy policy</a>.</>],
  ['engine', 'Firefox’s engine', <>Hune is built on Gecko, through Floorp, a Firefox fork. What we changed is the interface, the pages and the privacy defaults.</>],
  ['code', 'The code is public', <>All of it is on <a href={repo}>GitHub</a>, under the Mozilla Public License 2.0, for anyone to read.</>],
  ['choice', 'No extension without you', <>The welcome tour offers uBlock Origin, ticked. Untick it and nothing is installed.</>],
  ['shield', 'Updates are checked', <>Hune verifies the signature and the SHA-256 of an update before it installs it.</>],
  ['door', 'Easy to remove', <>Uninstall it from Windows Settings. It asks what to do with your Hune data, and keeps it unless you say otherwise.</>],
];

export default function DownloadPage() {
  return (
    <div className="m-sheet r-page p-page" id="top">
      <Nav home={false} />

      <main className="m-wrap dl">
        <div className="dl-hero" id="smartscreen">
          <header className="dl-head">
            <h1 className="m-title">Hune for Windows</h1>
            <p className="m-lede">Free and open source. Version {version}, for Windows 10 and 11 (64-bit).</p>
            <a className="btn dl-go" href={setup} aria-label="Download the Hune installer for Windows"><WindowsIcon />Download</a>
            <p className="p-fine dl-alt"><a href={portable}>Portable zip</a><a href="/releases">What&rsquo;s new</a></p>
            <p className="p-fine">Windows only for now. macOS and Linux are <a href="/roadmap">on the roadmap</a>.</p>
          </header>
          <InstallScene />
        </div>

        <section id="trust" className="p-sec" aria-labelledby="trust-h">
          <h2 className="p-h" id="trust-h">Can I trust it?</h2>
          <ul className="p-grid">
            {trust.map(([icon, h, text]) => (
              <li key={h} className="p-cell"><Icon name={icon} /><h3>{h}</h3><p>{text}</p></li>
            ))}
          </ul>
        </section>

        <section id="checksum" className="p-sec p-two" aria-labelledby="sum-h">
          <h2 className="p-h" id="sum-h">Check the file yourself</h2>
          <div className="dl-check">
            <p className="p-p">In PowerShell, in the folder where you saved it:</p>
            <CopyLine code="(Get-FileHash .\Hune-setup.exe).Hash" />
            <p className="p-p">
              It must give the same letters and digits as the line ending in <code>setup.exe</code> in{' '}
              <a href={sums}>SHA256SUMS</a>, published with the release. Capitals make no difference.
            </p>
          </div>
        </section>

        <section className="p-sec p-two" aria-labelledby="more-h">
          <h2 className="p-h" id="more-h">Good to know</h2>
          <div className="p-folds">
            <details className="p-fold">
              <summary>Installer or portable zip</summary>
              <div id="requirements">
                <div className="dl-kinds">
                  <div><h4>Installer</h4><p>For you only by default, without administrator rights. It adds Hune to the Start menu and to Default apps, and never makes it the default by itself.</p></div>
                  <div><h4>Portable zip</h4><p>Unzip it anywhere and run <code>hune.exe</code>. It is not listed in Default apps.</p></div>
                </div>
                <p className="p-p">Both keep your profile in <code>%APPDATA%\Hune</code>, outside the program&rsquo;s folder.</p>
              </div>
            </details>
            <details className="p-fold">
              <summary>How updates arrive</summary>
              <div id="updates">
                <p className="p-p">
                  At each launch, Hune asks <code>dl.hunebrowser.app</code> if there is a newer version. If there is, it downloads
                  the files that changed, checks them, and offers a restart. A copy installed for all users cannot replace itself: it points to the new installer instead.
                </p>
                <p className="p-p">To turn the check off, set <code>hune.update.enabled</code> to false in <code>hune://config</code>. More in the <a href="/docs#updates">docs</a>.</p>
              </div>
            </details>
            <details className="p-fold">
              <summary>Why the installer is not signed</summary>
              <div id="signing">
                <p className="p-p">
                  Hune applied to the SignPath Foundation&rsquo;s free programme for open source projects. The answer was no for
                  now: the project is too recent to show the public visibility the programme asks for. Another way to sign is
                  being looked at. Until then, the SHA-256 above is the way to be sure of the file.
                </p>
                <p className="p-p">Author, reviewer and approver: Thomas Devulder.</p>
              </div>
            </details>
          </div>
        </section>
      </main>

      <Footer home={false} />
    </div>
  );
}
