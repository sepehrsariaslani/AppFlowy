import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { verifyWorkerWebhooks } from './fixtures/worker-webhook-scenario.js';
import { verifyWorkerWebhookHttp } from './fixtures/worker-webhook-http-scenario.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('managed webhook delivery, signatures, retries, deduplication and revocation', {skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:6});
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    await verifyWorkerWebhooks(pool);
    await verifyWorkerWebhookHttp(pool);
  } finally { await pool.end(); }
});
