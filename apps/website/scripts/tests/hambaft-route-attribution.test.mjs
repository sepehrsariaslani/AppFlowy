import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import nextConfig from '../../next.config.mjs';

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function source(relativePath) {
  return readFile(path.join(websiteRoot, relativePath), 'utf8');
}

test('marketing redirects preserve localized legacy and guide routes', async () => {
  const [redirects, rewrites] = await Promise.all([nextConfig.redirects(), nextConfig.rewrites()]);
  const redirectSources = new Set(redirects.map(({ source }) => source));
  const rewriteSources = new Set(rewrites.map(({ source }) => source));

  for (const source of [
    '/appflowy-blocks',
    '/join',
    '/downloaded',
    '/contributors',
    '/subscribe-newsletter',
    '/compare/notion-vs-appflowy',
    '/blog/:path*',
    '/blog',
    '/guide',
    '/guide/:slug',
  ]) {
    assert.equal(redirectSources.has(source), false, `${source} must not be hidden by a redirect`);
  }

  assert.equal(rewriteSources.has('/blog'), false, '/blog must not be rewritten to the newsletter page');

  const pageMarkers = [
    ['app/appflowy-blocks/page.tsx', 'appflowy-legacy-blocks'],
    ['app/join/page.tsx', 'appflowy-legacy-careers'],
    ['app/downloaded/page.tsx', 'hambaft-legacy-download-notice'],
    ['app/contributors/page.tsx', 'appflowy-legacy-contributors'],
    ['app/subscribe-newsletter/page.tsx', 'hambaft-legacy-newsletter'],
    ['app/blog/page.tsx', 'createBlogIndexMetadata'],
    ['app/compare/notion-vs-appflowy/page.tsx', "const site_url = 'https://appflowy.com';"],
    ['app/guide/page.tsx', 'hambaft-guide-index'],
  ];

  for (const [file, marker] of pageMarkers) {
    assert.ok((await source(file)).includes(marker), `${file} should retain its attributed content`);
  }
});

test('download and expired invitation pages link to official AppFlowy destinations without claiming Hambaft installers', async () => {
  const [download, downloaded, expired] = await Promise.all([
    source('app/download/page.tsx'),
    source('app/downloaded/page.tsx'),
    source('app/invitation/expired/page.tsx'),
  ]);

  assert.match(download, /data-testid='hambaft-download-upstream'/);
  assert.match(download, /https:\/\/appflowy\.com\/download/);
  assert.match(download, /لینک نصب هم‌بافت هنوز در این سایت منتشر نشده است/);
  assert.match(downloaded, /Downloading/);
  assert.match(downloaded, /robots: \{ index: false, follow: true \}/);
  assert.match(expired, /https:\/\/appflowy\.com\/download/);
  assert.match(expired, /https:\/\/discord\.gg\/9Q2xaN37tV/);
});

test('AppFlowy Cloud pricing is never presented as Hambaft pricing', async () => {
  const redirects = await nextConfig.redirects();
  const pricingRedirects = redirects.filter(({ source }) => source === '/pricing' || source === '/pricing/:path*');
  const plans = await source('app/plans/page.tsx');

  assert.deepEqual(
    pricingRedirects.map(({ source, destination, permanent }) => ({ source, destination, permanent })),
    [
      { source: '/pricing', destination: '/plans', permanent: true },
      { source: '/pricing/:path*', destination: '/plans', permanent: true },
    ]
  );
  assert.match(plans, /ثبت سفارش یا تغییر سطح دسترسی انجام نمی‌شود/);
  assert.match(plans, /حساب پذیرندهٔ زرین‌پال/);
  assert.doesNotMatch(plans, /getCloudProPricing|CloudProPricing|BILLING_API_BASE_URL|billing\/api/);
});
