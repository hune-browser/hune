// The release notes moved to /releases. On the live site public/_redirects answers first; this page does the same anywhere else.
export const metadata = {
  title: { absolute: 'Hune releases | Hune' },
  alternates: { canonical: '/releases' },
  robots: { index: false, follow: true },
};

export default function Changelog() {
  return (
    <main style={{ padding: 32 }}>
      <meta httpEquiv="refresh" content="0; url=/releases" />
      <p>The release notes are on the <a href="/releases">releases page</a>.</p>
    </main>
  );
}
