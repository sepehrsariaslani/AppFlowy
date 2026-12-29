import { readFile } from 'node:fs/promises';

import pg from 'pg';

const databaseUrl = process.env.HAF_DATABASE_URL;

if (!databaseUrl) {
  throw new Error('HAF_DATABASE_URL is required');
}

const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');

try {
  await pool.query(schema);
  process.stdout.write('Hambaft Core schema is ready.\n');
} finally {
  await pool.end();
}
