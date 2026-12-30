import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

async function source(relativePath) {
  return readFile(path.join(repoRoot, relativePath), 'utf8');
}

function stringValues(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringValues);
  if (value && typeof value === 'object') return Object.values(value).flatMap(stringValues);
  return [];
}

test('web app advertises the Hambaft identity in Persian and English', async () => {
  const [html, favicon, helmet, faTranslations, enTranslations] = await Promise.all([
    source('apps/web/index.html'),
    source('apps/web/public/hambaft.svg'),
    source('apps/web/src/components/_shared/helmet/ViewHelmet.tsx'),
    source('apps/web/src/@types/translations/fa.json'),
    source('apps/web/src/@types/translations/en.json'),
  ]);

  assert.match(html, /<html lang="fa" dir="rtl"/);
  assert.match(html, /href="\/hambaft\.svg"/);
  assert.match(html, /https:\/\/hambaft\.ir\/hambaft-share/);
  assert.doesNotMatch(html, /AppFlowy/);
  assert.match(favicon, /<title>Hambaft<\/title>/);
  assert.match(helmet, /\/hambaft\.svg/);
  assert.match(helmet, /t\('appName'\)/);
  assert.doesNotMatch(helmet, /AppFlowy|appflowy\.svg/);
  assert.equal(JSON.parse(faTranslations).appName, 'هم‌بافت');
  assert.equal(JSON.parse(enTranslations).appName, 'Hambaft');
});

test('the website logo, favicon, and share card use the woven Hambaft mark', async () => {
  const [mark, wordmark, layout, notFound, shareCard] = await Promise.all([
    source('apps/website/public/hambaft-mark.svg'),
    source('apps/website/components/layout/hambaft-wordmark.tsx'),
    source('apps/website/app/layout.tsx'),
    source('apps/website/app/not-found.tsx'),
    source('apps/website/app/hambaft-share/route.tsx'),
  ]);

  assert.match(mark, /viewBox="0 0 256 256"/);
  assert.match(mark, /fill="#182642"/);
  assert.match(mark, /fill="#4169A1"/);
  assert.match(mark, /fill="#DC786A"/);
  assert.match(mark, /fill="#F7F8FA"/);
  assert.match(wordmark, /src='\/hambaft-mark\.svg'/);
  assert.match(layout, /import Favicon from '\.\.\/public\/hambaft-mark\.svg'/);
  assert.match(notFound, /url: '\/hambaft-mark\.svg'/);
  assert.match(shareCard, /viewBox=['"]0 0 256 256['"]/);
  assert.match(shareCard, /const blue = '#4169A1'/);
  assert.match(shareCard, /const orange = '#DC786A'/);
});

test('native app labels use Hambaft while installation identifiers stay compatible', async () => {
  const [splash, android, androidBuild, iosProject, iosPlist, macProject, webTranslations, faTranslations] =
    await Promise.all([
      source('frontend/appflowy_flutter/lib/user/presentation/screens/splash_screen.dart'),
      source('frontend/appflowy_flutter/android/app/src/main/AndroidManifest.xml'),
      source('frontend/appflowy_flutter/android/app/build.gradle'),
      source('frontend/appflowy_flutter/ios/Runner.xcodeproj/project.pbxproj'),
      source('frontend/appflowy_flutter/ios/Runner/Info.plist'),
      source('frontend/appflowy_flutter/macos/Runner.xcodeproj/project.pbxproj'),
      source('frontend/appflowy_flutter/assets/translations/en-US.json'),
      source('frontend/appflowy_flutter/assets/translations/fa.json'),
    ]);

  assert.match(splash, /assets\/images\/hambaft_mark\.svg/);
  assert.match(splash, /LocaleKeys\.appName\.tr\(\)/);
  assert.doesNotMatch(splash, /appflowy_launch_splash/);
  assert.match(android, /android:label="هم‌بافت"/);
  assert.match(androidBuild, /applicationId "io\.appflowy\.appflowy"/);
  assert.match(iosProject, /INFOPLIST_KEY_CFBundleDisplayName = "هم‌بافت"/);
  assert.match(iosProject, /PRODUCT_BUNDLE_IDENTIFIER = com\.appflowy\.appflowy\.flutter;/);
  assert.match(iosPlist, /<string>هم‌بافت<\/string>/);
  assert.match(iosPlist, /<string>appflowy-flutter<\/string>/);
  assert.match(macProject, /INFOPLIST_KEY_CFBundleDisplayName = "هم‌بافت"/);
  assert.equal(JSON.parse(webTranslations).appName, 'Hambaft');
  assert.equal(JSON.parse(faTranslations).appName, 'هم‌بافت');
});

test('translation text does not expose the upstream brand or support address', async () => {
  // Flutter assets are copied from resources/translations and are git-ignored generated output.
  for (const relativeDirectory of ['apps/web/src/@types/translations', 'frontend/resources/translations']) {
    const directory = path.join(repoRoot, relativeDirectory);

    for (const filename of (await readdir(directory)).filter((name) => name.endsWith('.json'))) {
      const translations = JSON.parse(await readFile(path.join(directory, filename), 'utf8'));
      const values = stringValues(translations).join('\n');

      assert.doesNotMatch(values, /AppFlowy|support@appflowy\.io/i, `${relativeDirectory}/${filename}`);
    }
  }
});

test('documentation and published-page fallbacks use Hambaft branding', async () => {
  const [middleware, nextConfig, metadata, shareCard, serverHtml] = await Promise.all([
    source('apps/website/middleware.ts'),
    source('apps/website/next.config.mjs'),
    source('apps/website/lib/hambaft-site-metadata.ts'),
    source('apps/website/app/hambaft-share/route.tsx'),
    source('apps/web/deploy/html.ts'),
  ]);

  assert.match(middleware, /new URL\('\/guide\/getting-started-hambaft', request\.url\)/);
  assert.doesNotMatch(nextConfig, /source: '\/appflowy-blocks'/);
  assert.doesNotMatch(nextConfig, /source: '\/guide(?:\/:slug)?'/);
  assert.match(metadata, /'https:\/\/hambaft\.ir'/);
  assert.match(metadata, /'https:\/\/docs\.hambaft\.ir'/);
  assert.match(shareCard, /Hambaft/);
  assert.doesNotMatch(shareCard, /AppFlowy/);
  assert.match(serverHtml, /https:\/\/hambaft\.ir\/hambaft-share/);
  assert.doesNotMatch(serverHtml, /@appflowy|\/og-image\.png/);
});

test('the Hambaft product hub stays Persian and out of the legacy AppFlowy sitemap', async () => {
  const [layout, metadata, sitemapGenerator, legacySitemap] = await Promise.all([
    source('apps/website/app/layout.tsx'),
    source('apps/website/lib/hambaft-site-metadata.ts'),
    source('apps/website/scripts/generate-sitemap.js'),
    source('apps/website/scripts/legacy-seo/sitemap.xml'),
  ]);

  assert.match(layout, /<html lang='fa' dir='rtl'/);
  assert.match(metadata, /'\/product'/);
  assert.match(metadata, /'\/product\/docs'/);
  assert.match(metadata, /'\/product\/calendar'/);
  assert.match(metadata, /'\/product\/search'/);
  assert.match(sitemapGenerator, /'product'/);
  assert.doesNotMatch(legacySitemap, /https:\/\/appflowy\.com\/product/);
});
