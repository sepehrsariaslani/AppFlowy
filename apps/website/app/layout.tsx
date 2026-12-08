import './globals.scss';
import { Inter } from 'next/font/google';
import type { Metadata, Viewport } from 'next';
import Favicon from '../public/hambaft-mark.svg';
import App from '@/components/layout/app';
import { OptionalPeydaStylesheet } from '@/components/layout/optional-peyda-stylesheet';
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

const metaTitle = 'هم‌بافت | فضای کار و مدیریت پروژه';
const metaDescription = 'هم‌بافت فضای کاری فارسی برای مدیریت پروژه، مستندات و داده‌های تیم است.';
const site_url = process.env.NEXT_PUBLIC_SITE_BASE_URL || 'https://hambaft.ir';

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
    locale: 'fa_IR',
    url: site_url,
    title: metaTitle,
    description: metaDescription,
    siteName: 'هم‌بافت',
    images: [
      {
        url: '/hambaft-share',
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
    images: ['/hambaft-share'],
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ua = getUAFromServer();
  const gitData = await getGitData();
  const hasPeydaWebFont = process.env.HAMBAFT_PEYDA_WEBFONT === '1';

  return (
    <html lang='fa' dir='rtl' data-hambaft-peyda={hasPeydaWebFont ? 'enabled' : 'disabled'} className={inter.variable}>
      <body id={'body'} lang='fa' dir='rtl'>
        <OptionalPeydaStylesheet enabled={hasPeydaWebFont} />
        <ChunkLoadErrorBoundary>
          <App ua={ua} gitData={gitData}>
            {children}
          </App>
        </ChunkLoadErrorBoundary>
      </body>
    </html>
  );
}
