import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp } from '../../src/app.ts';
import { migrate } from '../../src/db/migrate.ts';
import { silentLogger } from '../helpers.ts';

const MIGRATIONS = fileURLToPath(new URL('../../migrations', import.meta.url));

export const TEST_SECRET = 'a-fake-test-secret-of-at-least-32-characters';

// A real app on a real test database, in its own schema that is removed afterwards.
export async function createAuthHarness() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
  }

  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.query(`SET search_path TO ${schema}, public`);
  await migrate(admin, MIGRATIONS);

  const pool = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema},public`,
    max: 4,
  });
  const app = createApp({
    pool,
    logger: silentLogger,
    auth: { db: pool, token: { secret: TEST_SECRET, ttlSeconds: 900 }, refreshTtlDays: 30 },
  });

  return {
    app,
    pool,
    async close() {
      await pool.end();
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    },
  };
}
