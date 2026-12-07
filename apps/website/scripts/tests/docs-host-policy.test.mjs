import assert from 'node:assert/strict';
import test from 'node:test';

import { getDocsHostDecision } from '../../lib/hambaft-docs-host.ts';
import { hambaftPageMetadata, hambaftSitemap } from '../../lib/hambaft-site-metadata.ts';

const docsHost = 'docs.hambaft.ir';
const articleSlugs = new Set(['create-your-first-page']);

test('docs hostname serves the getting started guide at its root', () => {
  assert.deepEqual(getDocsHostDecision(docsHost, '/', '', docsHost, articleSlugs), {
    kind: 'rewrite',
    pathname: '/guide/getting-started-with-appflowy',
  });
});

test('docs article links use clean root paths while legacy guide paths redirect', () => {
  assert.deepEqual(getDocsHostDecision(docsHost, '/create-your-first-page', '', docsHost, articleSlugs), {
    kind: 'rewrite',
    pathname: '/guide/create-your-first-page',
  });
  assert.deepEqual(getDocsHostDecision(docsHost, '/guide/create-your-first-page', '', docsHost, articleSlugs), {
    kind: 'redirect',
    location: 'https://docs.hambaft.ir/create-your-first-page',
  });
});

test('marketing domain sends legacy guide links to the docs hostname', () => {
  assert.deepEqual(
    getDocsHostDecision('hambaft.ir', '/guide/create-your-first-page', '?from=help', docsHost, articleSlugs),
    {
      kind: 'redirect',
      location: 'https://docs.hambaft.ir/create-your-first-page?from=help',
    }
  );
});

test('guide metadata is canonical on the docs root-path hostname', () => {
  assert.equal(
    hambaftPageMetadata('/guide/getting-started-with-appflowy', 'شروع', 'راهنما').alternates.canonical,
    'https://docs.hambaft.ir/'
  );
  assert.equal(
    hambaftPageMetadata('/guide/create-your-first-page', 'صفحه', 'راهنما').alternates.canonical,
    'https://docs.hambaft.ir/create-your-first-page'
  );
});

test('marketing sitemap does not publish docs routes on the marketing origin', () => {
  const paths = hambaftSitemap('https://hambaft.example.invalid').map(({ url }) => url);
  assert.equal(
    paths.some((url) => new URL(url).pathname.startsWith('/guide')),
    false
  );
});
