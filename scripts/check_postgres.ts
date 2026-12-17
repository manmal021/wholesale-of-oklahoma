import { checkPostgresConnection, postgresPool } from '../backend/src/repositories/postgres.js';

try {
  if (!postgresPool) throw new Error('PostgreSQL connection settings are required.');
  await checkPostgresConnection();
  console.log('[PostgreSQL] Connection successful.');
} catch (error) {
  console.error('[PostgreSQL] Connection failed:', error);
  process.exitCode = 1;
} finally {
  await postgresPool?.end();
}
