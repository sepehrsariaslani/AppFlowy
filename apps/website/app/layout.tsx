import './globals.scss';
import { Inter } from 'next/font/google';
import type { Metadata, Viewport } from 'next';
import Favicon from '../public/appflowy.ico';
import OpenGraph from '../public/images/og-image.png';
import App from '@/components/layout/app';
import { getGitData } from '@/lib/get-git';
import { getUAFromServer } from '@/lib/get-os';
import { isMarketingPreview } from '@/lib/hambaft-site-metadata';
import { ChunkLoadErrorBoundary } from '@/components/error-boundary/chunk-load-error-boundary';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

// Self-hosted by Next at build time, so there is no fonts.gstatic.com connection
// to discover after the CSS parses. Inter ships as a variable font covering 100-900,
// so no explicit weight list is needed.
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-inter',
});

const metaTitle = 'Self-Hosted AI Workspace for Enterprise Teams | AppFlowy';
const metaDescription =
  'AppFlowy is a self-hosted AI workspace for enterprise teams to manage projects, wikis, and data with private AI, flexible databases, and full data control.';
const site_url = process.env.NEXT_PUBLIC_SITE_BASE_URL || 'https://appflowy.com';

export const metadata: Metadata = {
  metadataBase: new URL(site_url),
  title: metaTitle,
  description: metaDescription,
  robots: isMarketingPreview
    ? {
        index: false,
        follow: false,
      }
    : {
        index: true,
        follow: true,
      },
  icons: [
    {
      rel: 'icon',
      url: Favicon.src,
    },
  ],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: site_url,
    title: 'Bring projects, wikis, and teams together with AI',
    description: metaDescription,
    siteName: 'AppFlowy',
    images: [
      {
        url: OpenGraph.src,
        width: 1200,
        height: 630,
        alt: metaTitle,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: metaTitle,
    description: metaDescription,
    images: [OpenGraph.src],
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ua = getUAFromServer();
  const gitData = await getGitData();
  const hasPeydaWebFont = process.env.HAMBAFT_PEYDA_WEBFONT === '1';

  return (
    <html
      lang='en'
      data-hambaft-peyda={hasPeydaWebFont ? 'enabled' : 'disabled'}
      className={inter.variable}
    >
      <body id={'body'}>
        {hasPeydaWebFont ? (
          <style>{"@font-face{font-family:'Peyda Website';src:url('/fonts/hambaft/peyda-variable.woff2') format('woff2');font-style:normal;font-weight:100 900;font-display:swap;}"}</style>
        ) : null}
        <ChunkLoadErrorBoundary>
          <App ua={ua} gitData={gitData}>
            {children}
          </App>
        </ChunkLoadErrorBoundary>
      </body>
    </html>
  );
}
