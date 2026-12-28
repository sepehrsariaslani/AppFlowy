import type { Metadata, MetadataRoute } from 'next';

const upstreamHosts = ['appflowy.com', 'appflowy.io', 'appflowy.cloud'];
const brandName = 'هم‌بافت';
const icon = '/hambaft-mark.svg';

export function resolveHambaftSiteOrigin(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/\.$/, '');

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      upstreamHosts.some((upstream) => host === upstream || host.endsWith(`.${upstream}`))
    ) {
      return undefined;
    }

    return `https://${host}`;
  } catch {
    return undefined;
  }
}

export const hambaftSiteOrigin =
  resolveHambaftSiteOrigin(process.env.NEXT_PUBLIC_HAMBAFT_SITE_URL) ??
  resolveHambaftSiteOrigin(process.env.NEXT_PUBLIC_SITE_BASE_URL) ??
  'https://hambaft.ir';
export const hambaftDocsOrigin =
  resolveHambaftSiteOrigin(process.env.NEXT_PUBLIC_HAMBAFT_DOCS_URL ?? 'https://docs.hambaft.ir') ??
  'https://docs.hambaft.ir';
export const isMarketingPreview =
  process.env.ENVIRONMENT === 'test' ||
  process.env.ENVIRONMENT === 'development' ||
  process.env.VERCEL_ENV === 'preview' ||
  process.env.NODE_ENV !== 'production';

const hambaftPaths = [
  '/',
  '/product',
  '/product/all-features',
  '/product/docs',
  '/product/projects',
  '/product/databases',
  '/product/calendar',
  '/product/search',
  '/product/forms',
  '/product/ai',
  '/product/agents',
  '/product/enterprise-search',
  '/product/meeting-notes',
  '/product/wiki',
  '/product/automations',
  '/product/sites',
  '/for',
  '/for/enterprise',
  '/for/small-business',
  '/for/startups',
  '/for/developers',
  '/plans',
  '/templates',
  '/starter-kits',
  '/help',
  '/help/contact',
  '/compare/hambaft-vs-notion',
  '/use-cases',
  '/use-cases/project-management',
  '/use-cases/content-planning',
  '/use-cases/customer-follow-up',
  '/use-cases/meeting-follow-up',
  '/use-cases/income-expense',
  '/use-cases/client-approval',
  '/use-cases/sales-invoice',
  '/updates',
  '/about',
] as const;

type HambaftPath =
  | (typeof hambaftPaths)[number]
  | '/download'
  | '/guide'
  | `/guide/${string}`
  | `/product/${string}`
  | `/for/${string}`;

export function hambaftSitemap(origin = hambaftSiteOrigin): MetadataRoute.Sitemap {
  return origin ? hambaftPaths.map((path) => ({ url: new URL(path, origin).href })) : [];
}

export function hambaftRobots(origin = hambaftSiteOrigin, preview = isMarketingPreview): MetadataRoute.Robots {
  if (!origin || preview) return { rules: { userAgent: '*', disallow: '/' } };

  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: new URL('/sitemap.xml', origin).href,
  };
}

function hambaftCanonical(path: HambaftPath): string | undefined {
  if (path === '/guide' || path.startsWith('/guide/')) {
    const docsPath = path === '/guide' || path === '/guide/getting-started-hambaft' ? '/' : path.replace(/^\/guide/, '');

    return hambaftDocsOrigin ? new URL(docsPath, hambaftDocsOrigin).href : undefined;
  }

  return hambaftSiteOrigin ? new URL(path, hambaftSiteOrigin).href : undefined;
}

export function hambaftPageMetadata(path: HambaftPath, title: string, description: string): Metadata {
  const canonical = hambaftCanonical(path);
  const index = Boolean(canonical) && !isMarketingPreview;
  const imageOrigin = path.startsWith('/guide/') || path === '/guide' ? hambaftDocsOrigin : hambaftSiteOrigin;
  const image = imageOrigin ? new URL('/hambaft-share', imageOrigin).href : undefined;
  const images = image ? [{ url: image, width: 1200, height: 630, alt: 'هم‌بافت، فضای کار و مدیریت پروژه' }] : [];

  return {
    title,
    description,
    alternates: canonical ? { canonical } : null,
    robots: { index, follow: index },
    icons: { icon: [{ url: icon, type: 'image/svg+xml', sizes: 'any' }] },
    openGraph: { type: 'website', locale: 'fa_IR', siteName: brandName, title, description, url: canonical, images },
    twitter: { card: image ? 'summary_large_image' : 'summary', title, description, images },
  };
}

export function hambaftPageSchema(path: HambaftPath, title: string, description: string): Record<string, unknown> {
  const canonical = hambaftCanonical(path);
  const siteOrigin = path.startsWith('/guide/') || path === '/guide' ? hambaftDocsOrigin : hambaftSiteOrigin;
  const page = {
    '@type': 'WebPage',
    name: title,
    description,
    inLanguage: 'fa',
    ...(canonical ? { url: canonical, '@id': `${canonical}#page`, isPartOf: { '@id': `${siteOrigin}/#site` } } : {}),
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [
      ...(siteOrigin
        ? [
            {
              '@type': 'WebSite',
              '@id': `${siteOrigin}/#site`,
              url: `${siteOrigin}/`,
              name: brandName,
              alternateName: 'Hambaft',
              inLanguage: 'fa',
            },
          ]
        : []),
      page,
    ],
  };
}
