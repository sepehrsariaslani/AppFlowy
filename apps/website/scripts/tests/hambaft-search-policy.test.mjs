import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hambaftPageMetadata,
  hambaftRobots,
  hambaftSiteOrigin,
  hambaftSitemap,
  resolveHambaftSiteOrigin,
} from '../../lib/hambaft-site-metadata.ts';

test('production robots points to the Hambaft-only sitemap on the configured origin', () => {
  const origin = resolveHambaftSiteOrigin('https://hambaft.example.invalid/');

  assert.deepEqual(hambaftRobots(origin, false), {
    rules: { userAgent: '*', allow: '/' },
    sitemap: 'https://hambaft.example.invalid/sitemap.xml',
  });
  assert.deepEqual(
    hambaftSitemap(origin).map(({ url }) => url),
    [
      'https://hambaft.example.invalid/',
      'https://hambaft.example.invalid/product',
      'https://hambaft.example.invalid/product/all-features',
      'https://hambaft.example.invalid/product/docs',
      'https://hambaft.example.invalid/product/projects',
      'https://hambaft.example.invalid/product/databases',
      'https://hambaft.example.invalid/product/calendar',
      'https://hambaft.example.invalid/product/search',
      'https://hambaft.example.invalid/product/forms',
      'https://hambaft.example.invalid/product/ai',
      'https://hambaft.example.invalid/product/agents',
      'https://hambaft.example.invalid/product/enterprise-search',
      'https://hambaft.example.invalid/product/meeting-notes',
      'https://hambaft.example.invalid/product/wiki',
      'https://hambaft.example.invalid/product/automations',
      'https://hambaft.example.invalid/product/sites',
      'https://hambaft.example.invalid/for',
      'https://hambaft.example.invalid/for/enterprise',
      'https://hambaft.example.invalid/for/small-business',
      'https://hambaft.example.invalid/for/startups',
      'https://hambaft.example.invalid/for/developers',
      'https://hambaft.example.invalid/plans',
      'https://hambaft.example.invalid/download',
      'https://hambaft.example.invalid/templates',
      'https://hambaft.example.invalid/starter-kits',
      'https://hambaft.example.invalid/help',
      'https://hambaft.example.invalid/help/contact',
      'https://hambaft.example.invalid/compare/hambaft-vs-notion',
      'https://hambaft.example.invalid/use-cases',
      'https://hambaft.example.invalid/use-cases/project-management',
      'https://hambaft.example.invalid/use-cases/content-planning',
      'https://hambaft.example.invalid/use-cases/customer-follow-up',
      'https://hambaft.example.invalid/use-cases/meeting-follow-up',
      'https://hambaft.example.invalid/use-cases/income-expense',
      'https://hambaft.example.invalid/use-cases/client-approval',
      'https://hambaft.example.invalid/use-cases/sales-invoice',
      'https://hambaft.example.invalid/updates',
      'https://hambaft.example.invalid/about',
    ]
  );
  assert.equal(
    hambaftPageMetadata('/guide/getting-started-hambaft', 'شروع', 'راهنما').alternates.canonical,
    'https://docs.hambaft.ir/'
  );
  assert.equal(
    hambaftPageMetadata('/guide/create-your-first-page', 'صفحه', 'راهنما').alternates.canonical,
    'https://docs.hambaft.ir/create-your-first-page'
  );
});

test('preview rules do not announce a sitemap and upstream origins are not accepted', () => {
  assert.deepEqual(hambaftRobots('https://hambaft.example.invalid', true), {
    rules: { userAgent: '*', disallow: '/' },
  });
  for (const invalid of [
    'https://help.appflowy.com',
    'https://appflowy.cloud',
    'http://example.test',
    'https://example.test/sales',
  ]) {
    assert.equal(resolveHambaftSiteOrigin(invalid), undefined);
  }

  assert.equal(hambaftSiteOrigin, 'https://hambaft.ir');
  assert.equal(hambaftSitemap()[0].url, 'https://hambaft.ir/');
  assert.deepEqual(hambaftRobots(undefined, false), {
    rules: { userAgent: '*', allow: '/' },
    sitemap: 'https://hambaft.ir/sitemap.xml',
  });
});
