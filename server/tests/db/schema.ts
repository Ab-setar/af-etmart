import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Client } from 'pg';
import { migrate } from '../../src/db/migrate.ts';

const MIGRATIONS = fileURLToPath(new URL('../../migrations', import.meta.url));

// Runs the real migrations in a new empty schema, then removes it.
export async function withMigratedSchema(run: (client: Client) => Promise<void>) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
  }

  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const client = new pg.Client({ connectionString: url });
  await client.connect();

  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    // "public" stays on the path so installed extensions can be found.
    await client.query(`SET search_path TO ${schema}, public`);
    await migrate(client, MIGRATIONS);
    await run(client);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.end();
  }
}
