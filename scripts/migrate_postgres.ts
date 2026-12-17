import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { postgresPool } from '../backend/src/repositories/postgres.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'backend', 'migrations');

function createMigrationPool(): Pool | null {
  const migrationSettings = [
    process.env.WOO_MIGRATION_HOST,
    process.env.WOO_MIGRATION_DATABASE,
    process.env.WOO_MIGRATION_USERNAME,
    process.env.WOO_MIGRATION_PASSWORD,
  ];

  if (migrationSettings.some((value) => value !== undefined)) {
    const host = process.env.WOO_MIGRATION_HOST;
    const database = process.env.WOO_MIGRATION_DATABASE;
    const user = process.env.WOO_MIGRATION_USERNAME;
    const password = process.env.WOO_MIGRATION_PASSWORD;
    if (!host?.trim() || !database?.trim() || !user?.trim() || !password) {
      throw new Error(
        'WOO_MIGRATION_HOST, WOO_MIGRATION_DATABASE, WOO_MIGRATION_USERNAME, and WOO_MIGRATION_PASSWORD are all required.'
      );
    }

    const port = Number(process.env.WOO_MIGRATION_PORT ?? '5432');
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('WOO_MIGRATION_PORT must be an integer between 1 and 65535.');
    }

    const caPath = process.env.WOO_MIGRATION_CA_FILE
      ?? path.join(root, 'certs', 'global-bundle.pem');
    return new Pool({
      host,
      port,
      database,
      user,
      password,
      ssl: { ca: readFileSync(caPath), rejectUnauthorized: true },
      max: 1,
      connectionTimeoutMillis: 10_000,
    });
  }

  return postgresPool;
}

const migrationPool = createMigrationPool();

try {
  if (!migrationPool) throw new Error('PostgreSQL migration connection settings are required.');

  await migrationPool.query(`
    CREATE TABLE IF NOT EXISTS woo_schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const migrationFiles = (await fs.readdir(migrationsDir))
    .filter((name) => name.endsWith('.sql'))
    .sort();

  for (const filename of migrationFiles) {
    const alreadyApplied = await migrationPool.query(
      'SELECT 1 FROM woo_schema_migrations WHERE filename = $1',
      [filename]
    );
    if (alreadyApplied.rowCount) continue;

    const sql = await fs.readFile(path.join(migrationsDir, filename), 'utf8');
    const client = await migrationPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO woo_schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      console.log(`[PostgreSQL] Applied migration ${filename}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
} catch (error) {
  console.error('[PostgreSQL] Migration failed:', error);
  process.exitCode = 1;
} finally {
  await migrationPool?.end();
}
