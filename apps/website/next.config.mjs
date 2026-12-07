import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const path = require('path');
const __dirname = path.dirname(new URL(import.meta.url).pathname);

import remarkGfm from 'remark-gfm';
import { resolveStaticAssetPrefix } from './lib/static-asset-prefix.mjs';

const withMDX = require('@next/mdx')({
  transpilePackages: ['next-mdx-remote'],
  extension: /\.mdx?$/,
  options: {
    remarkPlugins: [remarkGfm],
    rehypePlugins: [],
    // This is required for `MDXProvider` component
    providerImportSource: '@mdx-js/react',
  },
});

try {
  require('./env.js');
} catch (e) {
  console.log('Error loading .env file');
}

const isProd = process.env.NODE_ENV === 'production';

const assetPrefix = resolveStaticAssetPrefix(isProd, process.env.NEXT_PUBLIC_WEBSITE_ASSET_PREFIX);

const securityHeaders = [
  {
    key: 'X-Frame-Options',
    value: 'SAMEORIGIN',
  },
];
const redirects = () => {
  return [
    { source: '/contact', destination: '/help/contact', permanent: true },
    { source: '/what-is-new', destination: '/updates', permanent: true },
    { source: '/appflowy-blocks', destination: 'https://docs.hambaft.ir/', permanent: true },
    { source: '/join', destination: '/about', permanent: true },
    { source: '/downloaded', destination: '/download', permanent: true },
    { source: '/contributors', destination: '/about', permanent: true },
    { source: '/pricing', destination: '/plans', permanent: true },
    { source: '/subscribe-newsletter', destination: '/updates', permanent: true },
    { source: '/pricing/:path*', destination: '/plans', permanent: true },
    { source: '/compare/notion-vs-appflowy', destination: '/compare/hambaft-vs-notion', permanent: true },
    { source: '/compare/appflowy-vs-:competitor', destination: '/', permanent: true },
    { source: '/blog/:path*', destination: '/help', permanent: true },
    { source: '/blog', destination: '/updates', permanent: true },
    {
      source: '/guide',
      destination: 'https://docs.hambaft.ir',
      permanent: true,
    },
    {
      source: '/guide/:slug',
      destination: 'https://docs.hambaft.ir/:slug',
      permanent: true,
    },
    {
      source: '/blog/best-open-source-clickup-alternatives',
      destination: '/blog/best-clickup-alternatives',
      permanent: true,
    },
    {
      source: '/blog/page/1',
      destination: '/blog',
      permanent: true,
    },
    {
      source: '/blog/use-kanban-in-team-project-management',
      destination: '/blog/appflowy-kanban-in-project-management',
      permanent: true,
    },
  ];
};
const rewrites = () => {
  return [
    {
      source: '/privacy/app',
      destination: '/privacy',
    },
    {
      source: '/terms/app',
      destination: '/terms',
    },
    {
      source: '/crm/v3/:path*',
      destination: 'https://api.hubapi.com/crm/v3/:path*',
    },
    {
      source: '/downloading',
      destination: '/downloaded',
    },
    {
      source: '/whatsnew',
      destination: '/what-is-new',
    },
    {
      source: '/blocks',
      destination: '/appflowy-blocks',
    },
    {
      source: '/careers',
      destination: '/join',
    },
    {
      source: '/blog',
      destination: '/subscribe-newsletter',
    },
    {
      source: '/privacy/mobile',
      destination: '/privacy/app',
    },
    {
      source: '/template-center',
      destination: '/templates',
    },
    {
      source: '/template-center/:path*',
      destination: '/templates/:path*',
    },
    {
      source: '/compare',
      destination: '/compare/hambaft-vs-notion',
    },
  ];
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  output: 'standalone', // Enable standalone output for smaller Docker images
  compress: true, // Enable gzip compression
  poweredByHeader: false, // Remove X-Powered-By header
  pageExtensions: ['ts', 'tsx', 'js', 'jsx', 'md', 'mdx'],
  sassOptions: {
    includePaths: [path.join(__dirname, 'styles')],
  },

  // Same origin by default. An explicitly configured CDN serves _next/static only.
  assetPrefix,
  redirects,
  rewrites,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
    minimumCacheTTL: 60 * 60 * 24 * 7,
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // Apply these headers to all routes in your application.
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        // Development chunk URLs are reused after edits; only production chunks are immutable.
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: isProd ? 'public, max-age=31536000, immutable' : 'no-store, must-revalidate',
          },
        ],
      },
      {
        // Cache SVG sprite sheet for 1 year (immutable)
        source: '/images/company-logos-sprite.svg',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/:all*(docx)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
    ];
  },
};

export default withMDX(nextConfig);
