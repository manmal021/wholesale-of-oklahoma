import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const inspectPool = `
  const { postgresPool } = await import('./backend/src/repositories/postgres.ts');
  if (!postgresPool) throw new Error('Expected a PostgreSQL pool');
  const options = postgresPool.options;
  console.log(JSON.stringify({
    host: options.host,
    port: options.port,
    database: options.database,
    user: options.user,
    passwordMatches: options.password === 'test:password@with/special',
    verifiedTls: options.ssl?.rejectUnauthorized === true,
    hasCa: String(options.ssl?.ca).includes('BEGIN CERTIFICATE'),
    connectionString: options.connectionString ?? null,
  }));
  await postgresPool.end();
`;

function run(extra: Record<string, string>) {
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', inspectPool], {
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      WOO_TEST_MODE: 'false',
      DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
      PGHOST: 'unused-vercel-host',
      WOO_RDS_HOST: 'db.example.test',
      WOO_RDS_PORT: '5432',
      WOO_RDS_DATABASE: 'wholesale_staging',
      WOO_RDS_USERNAME: 'woo_app',
      WOO_RDS_PASSWORD: 'test:password@with/special',
      ...extra,
    },
  });
}

test('RDS uses its explicit credentials and verified TLS instead of other connection settings', () => {
  const result = run({});
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    host: 'db.example.test',
    port: 5432,
    database: 'wholesale_staging',
    user: 'woo_app',
    passwordMatches: true,
    verifiedTls: true,
    hasCa: true,
    connectionString: null,
  });
});

test('incomplete RDS settings and invalid ports fail instead of falling back', () => {
  const missingPassword = run({ WOO_RDS_PASSWORD: '' });
  assert.notEqual(missingPassword.status, 0);
  assert.match(missingPassword.stderr, /WOO_RDS_HOST, WOO_RDS_DATABASE, WOO_RDS_USERNAME, and WOO_RDS_PASSWORD are all required/);

  const invalidPort = run({ WOO_RDS_PORT: '0' });
  assert.notEqual(invalidPort.status, 0);
  assert.match(invalidPort.stderr, /WOO_RDS_PORT must be an integer/);
});

test('a missing RDS CA file fails closed', () => {
  const result = run({ WOO_RDS_CA_FILE: '/nonexistent/woo-rds-ca.pem' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ENOENT/);
});

test('test mode never uses RDS credentials', () => {
  const result = run({
    NODE_ENV: 'test',
    WOO_TEST_MODE: 'true',
    WOO_TEST_DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  });
  assert.equal(result.status, 0, result.stderr);
  const options = JSON.parse(result.stdout);
  assert.equal(options.connectionString, 'postgresql://test:test@localhost:5432/test');
  assert.notEqual(options.host, 'db.example.test');
});
