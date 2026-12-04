import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadEnv } from '../src/config/env.ts';
import { migrate } from '../src/db/migrate.ts';

const directory = fileURLToPath(new URL('../migrations', import.meta.url));
const config = loadEnv();
const client = new pg.Client({
  connectionString: process.env.MIGRATION_DATABASE_URL ?? config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
});

try {
  await client.connect();
  const applied = await migrate(client, directory);

  for (const name of applied) console.log(`Applied ${name}`);
  console.log(applied.length ? 'Migrations complete' : 'No pending migrations');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
