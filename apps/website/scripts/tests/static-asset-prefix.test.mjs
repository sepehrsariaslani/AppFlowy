import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveStaticAssetPrefix } from '../../lib/static-asset-prefix.mjs';

test('production uses same-origin assets unless a separate CDN is explicitly provided', () => {
  assert.equal(resolveStaticAssetPrefix(true, undefined), undefined);
  assert.equal(resolveStaticAssetPrefix(true, ' '), undefined);
  assert.equal(resolveStaticAssetPrefix(true, 'https://assets.example.test/hambaft/'), 'https://assets.example.test/hambaft');
  assert.equal(resolveStaticAssetPrefix(true, 'https://assets.example.test/'), 'https://assets.example.test');
  assert.equal(resolveStaticAssetPrefix(false, 'https://assets.example.test'), undefined);
});

test('does not allow insecure or decorated CDN inputs', () => {
  for (const input of ['http://assets.example.test', '//assets.example.test', '/assets', 'https://a:b@assets.example.test/', 'https://assets.example.test/?key=1', 'https://assets.example.test/#test']) {
    assert.equal(resolveStaticAssetPrefix(true, input), undefined, input);
  }
});
