import { Hero } from '../components/Hero';
import { SmoothScroll } from '../components/SmoothScroll';
import { Motion } from '../components/sections/Motion';
import { Manifesto } from '../components/sections/Manifesto';
import { PromoVideo } from '../components/sections/PromoVideo';
import { LiveDemo } from '../components/sections/LiveDemo';
import { Scenes } from '../components/sections/Scenes';
import { Features } from '../components/sections/Features';
import { Status } from '../components/sections/Status';
import { Dawn } from '../components/sections/Dawn';
import { Footer } from '../components/sections/Footer';
import { siteUrl, siteName, description } from '../content/site';
import { repo } from '../components/links';
import './sections.css';
import './demo.css';

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      '@id': `${siteUrl}/#app`,
      name: siteName,
      description,
      url: siteUrl,
      applicationCategory: 'BrowserApplication',
      operatingSystem: 'Windows',
      softwareVersion: '1',
      isAccessibleForFree: true,
      sameAs: [repo],
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    { '@type': 'WebSite', '@id': `${siteUrl}/#site`, name: siteName, url: siteUrl, inLanguage: 'en' },
    { '@type': 'Organization', '@id': `${siteUrl}/#org`, name: siteName, url: siteUrl, logo: `${siteUrl}/icon-512.png`, sameAs: [repo] },
  ],
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SmoothScroll />
      <Hero />
      <Motion>
        <Manifesto />
        <PromoVideo />
        <LiveDemo />
        <Scenes />
        <Features />
        <Status />
        <Dawn />
        <Footer />
      </Motion>
    </>
  );
}
