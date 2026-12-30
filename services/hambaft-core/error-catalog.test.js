import assert from 'node:assert/strict';
import test from 'node:test';

import { handleBundledErrorCatalogRequest } from './error-catalog.js';

test('public error catalog request returns the explicit bundled-copy response', () => {
  let status;
  let headers;
  let ended = false;
  const response = {
    writeHead(nextStatus, nextHeaders) { status = nextStatus; headers = nextHeaders; },
    end() { ended = true; },
  };

  assert.equal(handleBundledErrorCatalogRequest({ method: 'GET' }, response, '/api/error-messages'), true);
  assert.equal(status, 204);
  assert.deepEqual(headers, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  assert.equal(ended, true);
});

test('other methods and routes do not match the public error catalog handler', () => {
  const response = { writeHead() { assert.fail('should not write a response'); }, end() { assert.fail('should not end'); } };
  assert.equal(handleBundledErrorCatalogRequest({ method: 'POST' }, response, '/api/error-messages'), false);
  assert.equal(handleBundledErrorCatalogRequest({ method: 'GET' }, response, '/api/error-messages/'), false);
});
