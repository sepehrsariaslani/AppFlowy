import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHUNK_RETRY_COOLDOWN,
  CHUNK_RETRY_KEY,
  isChunkLoadFailure,
  markManualChunkRetry,
  shouldAutoRetryChunk,
} from '../../lib/chunk-retry.ts';

function setup() {
  const data = new Map();
  return () => ({
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  });
}

test('distinguishes a script/style chunk failure from an unrelated render error', () => {
  assert.equal(isChunkLoadFailure({ name: 'ChunkLoadError' }), true);
  assert.equal(isChunkLoadFailure({ code: 'CSS_CHUNK_LOAD_FAILED' }), true);
  assert.equal(isChunkLoadFailure(new Error('Loading CSS chunk 1 failed')), true);
  assert.equal(isChunkLoadFailure(new Error('Invalid title')), false);
  assert.equal(isChunkLoadFailure(null), false);
});

test('a marker survives a reload; automatic retry becomes available after cooldown', () => {
  const storage = setup();
  const start = 10_000;
  assert.equal(shouldAutoRetryChunk(storage, start), true);
  assert.equal(storage().getItem(CHUNK_RETRY_KEY), String(start));
  assert.equal(shouldAutoRetryChunk(storage, start + 1), false);
  assert.equal(shouldAutoRetryChunk(storage, start + CHUNK_RETRY_COOLDOWN), true);
});

test('blocked, throwing, or non-persistent storage never causes an automatic retry loop', () => {
  const blocked = () => { throw new Error('blocked'); };
  const writesFail = () => ({
    getItem: () => null,
    setItem: () => { throw new Error('quota'); },
  });
  const ignoredWrites = () => ({ getItem: () => null, setItem: () => {} });

  for (const storage of [blocked, writesFail, ignoredWrites]) {
    assert.equal(shouldAutoRetryChunk(storage, 10_000), false);
    assert.doesNotThrow(() => markManualChunkRetry(storage, 10_000));
  }
});

test('an explicit manual reload does not immediately trigger an extra automatic one', () => {
  const storage = setup();
  markManualChunkRetry(storage, 10_000);
  assert.equal(shouldAutoRetryChunk(storage, 10_001), false);
  assert.equal(shouldAutoRetryChunk(setup(), 10_001), true);
});
