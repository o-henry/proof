import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

import { Pool } from 'pg';

import { loadConfig } from '../config.js';

const config = loadConfig();
if (config.databaseUrl === undefined) throw new Error('DATABASE_URL is required for migrations.');

const migrationsDirectory = new URL('../../../../infra/migrations/', import.meta.url);
const pool = new Pool({
  connectionString: config.databaseUrl,
  application_name: 'nowproof-migrate',
});

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _nowproof_migrations (
      filename text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz(3) NOT NULL DEFAULT now()
    )
  `);
  const fileNames = (await readdir(migrationsDirectory))
    .filter((fileName) => /^\d+_[a-z0-9_]+\.sql$/u.test(fileName))
    .sort();

  for (const fileName of fileNames) {
    const source = await readFile(new URL(fileName, migrationsDirectory), 'utf8');
    const checksum = createHash('sha256').update(source).digest('hex');
    const existing = await pool.query<{ checksum: string }>(
      'SELECT checksum FROM _nowproof_migrations WHERE filename = $1',
      [fileName],
    );
    const applied = existing.rows[0];
    if (applied !== undefined) {
      if (applied.checksum !== checksum) {
        throw new Error(`Applied migration checksum changed: ${fileName}`);
      }
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(source);
      await client.query('INSERT INTO _nowproof_migrations (filename, checksum) VALUES ($1, $2)', [
        fileName,
        checksum,
      ]);
      await client.query('COMMIT');
      console.log(`applied migration ${fileName}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
} finally {
  await pool.end();
}
