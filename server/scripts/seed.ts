import pg from 'pg';
import { loadEnv } from '../src/config/env.ts';
import { assertSafeToSeed, seed } from '../src/db/seed.ts';
import { hashPassword } from '../src/lib/password.ts';

const config = loadEnv();
assertSafeToSeed(config.nodeEnv, config.databaseUrl);

const password = process.env.SEED_PASSWORD;
if (!password || password.length < 12) {
  throw new Error('Set SEED_PASSWORD (at least 12 characters) in .env');
}

const client = new pg.Client({ connectionString: config.databaseUrl });

try {
  await client.connect();
  const added = await seed(client, await hashPassword(password));
  console.log(added ? 'Demo data added' : 'Demo data already exists');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
