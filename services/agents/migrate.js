import { readFile } from 'node:fs/promises';
import pg from 'pg';
if (!process.env.AGENTS_DATABASE_URL) throw new Error('AGENTS_DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.AGENTS_DATABASE_URL });
const client = await pool.connect();
try {
  await client.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('./workers-schema.sql', import.meta.url), 'utf8'));
  await client.query(await readFile(new URL('./agent-studio-schema.sql', import.meta.url), 'utf8'));
  // Concurrent index creation must run outside the schema's multi-statement transaction.
  await client.query("SET lock_timeout = '2s'");
  await client.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS message_sender_latest
    ON hambaft_agents.messages (workspace_id,conversation_id,sender_id,(id::text) DESC)`);
  const index = await client.query(`SELECT indisvalid FROM pg_index
    WHERE indexrelid=to_regclass('hambaft_agents.message_sender_latest')`);
  if (!index.rows[0]?.indisvalid) {
    throw new Error('message_sender_latest is invalid; inspect and rebuild the index concurrently');
  }
} finally {
  client.release();
  await pool.end();
}
