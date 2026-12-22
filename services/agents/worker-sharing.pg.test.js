import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { verifyWorkerSharing } from './fixtures/worker-sharing-scenario.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
test('member sharing enforces connection, management, source and revocation across projects', {skip:!url,timeout:60000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:6});
  try {
    const name=(await pool.query('SELECT current_database() AS name')).rows[0].name;
    assert.match(name,/^hambaft_agents_test_/,'Use a dedicated test database');
    const schema=await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8');
    await pool.query(schema); await pool.query(schema);
    await verifyWorkerSharing(pool);
  } finally { await pool.end(); }
});
