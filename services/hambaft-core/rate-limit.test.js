import assert from 'node:assert/strict';
import test from 'node:test';

import { rateLimit } from './auth.js';

function createPool() {
  const counts = new Map();
  const suppliedKeys = [];
  return {
    suppliedKeys,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO hambaft_core.auth_rate_limits')) {
        const [key] = values;
        suppliedKeys.push(key);
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return { rows: [{ request_count: count }] };
      }
      if (sql.includes('DELETE FROM hambaft_core.auth_rate_limits')) return { rows: [], rowCount: 0 };
      throw new Error('Unexpected query in rate-limit test');
    },
  };
}

const request = (ip) => ({ socket: { remoteAddress: ip } });

test('shares the request window across handler instances and rejects after the configured threshold', async () => {
  const pool = createPool();

  await rateLimit(pool, request('203.0.113.8'), 'signup', 'member@example.test', 2);
  await rateLimit(pool, request('203.0.113.8'), 'signup', 'member@example.test', 2);
  await assert.rejects(
    rateLimit(pool, request('203.0.113.8'), 'signup', 'member@example.test', 2),
    (error) => error.status === 429 && error.code === 'rate_limit_exceeded'
  );

  assert.equal(new Set(pool.suppliedKeys).size, 1);
  assert.match(pool.suppliedKeys[0], /^[a-f0-9]{64}$/);
  assert.ok(!pool.suppliedKeys.includes('member@example.test'));
});

test('keeps rate-limit buckets separate by action and client address', async () => {
  const pool = createPool();

  await rateLimit(pool, request('203.0.113.8'), 'signup', 'same@example.test', 1);
  await rateLimit(pool, request('203.0.113.8'), 'password', 'same@example.test', 1);
  await rateLimit(pool, request('203.0.113.9'), 'signup', 'same@example.test', 1);

  assert.equal(new Set(pool.suppliedKeys).size, 3);
});
