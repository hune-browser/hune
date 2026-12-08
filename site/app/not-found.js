export const metadata = {
  title: { absolute: 'Page not found | Hune' },
  alternates: { canonical: null },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
      <div>
        <h1>This page is not here.</h1>
        <p><a href="/">Back to the home page</a></p>
      </div>
    </main>
  );
}
