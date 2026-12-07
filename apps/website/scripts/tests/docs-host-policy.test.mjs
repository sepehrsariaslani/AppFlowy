import assert from 'node:assert/strict';
import test from 'node:test';

import { hambaftPageMetadata, hambaftSitemap } from '../../lib/hambaft-site-metadata.ts';

test('guide metadata is canonical on the docs root-path hostname', () => {
  assert.equal(
    hambaftPageMetadata('/guide/getting-started-with-appflowy', 'شروع', 'راهنما').alternates.canonical,
    'https://docs.hambaft.ir/',
  );
  assert.equal(
    hambaftPageMetadata('/guide/create-your-first-page', 'صفحه', 'راهنما').alternates.canonical,
    'https://docs.hambaft.ir/create-your-first-page',
  );
});

test('marketing sitemap does not publish docs routes on the marketing origin', () => {
  const paths = hambaftSitemap('https://hambaft.example.invalid').map(({ url }) => url);
  assert.equal(paths.some((url) => new URL(url).pathname.startsWith('/guide')), false);
});
