import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeXml, inspectPage, parseSitemapLocations } from '../check-deployed-hambaft-site.js';

test('sitemap locations decode XML entities and ignore surrounding whitespace', () => {
  const locations = parseSitemapLocations(
    '<urlset><url><loc> https://hambaft.ir/help?a=1&amp;b=2 </loc></url><url><loc>https://hambaft.ir/</loc></url></urlset>'
  );

  assert.deepEqual(locations, ['https://hambaft.ir/help?a=1&b=2', 'https://hambaft.ir/']);
  assert.equal(decodeXml('&lt;هم‌بافت&gt;'), '<هم‌بافت>');
});

test('a sitemap page passes only with Persian RTL, a title, an h1, an indexable self-canonical', () => {
  const html = `
    <html dir="rtl" lang="fa">
      <head><title>هم‌بافت | محصول</title><link rel="canonical" href="https://hambaft.ir/product"></head>
      <body><h1>فضای کار تیمی</h1></body>
    </html>`;

  assert.deepEqual(inspectPage(html, 'https://hambaft.ir/product/', 'https://hambaft.ir/product'), []);
});

test('page audit reports redirect, language, canonical, noindex, and missing content defects', () => {
  const html = `
    <html lang="en" dir="ltr">
      <head>
        <title></title>
        <link rel="canonical" href="https://appflowy.com/product">
        <meta name="robots" content="noindex, nofollow">
      </head>
      <body></body>
    </html>`;

  assert.deepEqual(inspectPage(html, 'https://hambaft.ir/product', 'https://hambaft.ir/plans'), [
    'redirects to https://hambaft.ir/plans',
    'html lang is en, expected fa',
    'html dir is ltr, expected rtl',
    'title is missing',
    'a non-empty h1 is missing',
    'canonical is https://appflowy.com/product',
    'production HTML contains noindex',
  ]);
});
