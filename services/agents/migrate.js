import { readFile } from 'node:fs/promises';
import pg from 'pg';
if (!process.env.AGENTS_DATABASE_URL) throw new Error('AGENTS_DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: process.env.AGENTS_DATABASE_URL });
try {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
} finally {
  await pool.end();
}
