import pg from 'pg';
import type { Config } from '../config/env.ts';
import type { Logger } from '../lib/logger.ts';

const { Pool } = pg;

// The smallest interface the health check needs, so tests can use a fake.
export interface Queryable {
  query(sql: string): Promise<unknown>;
}

export function createPool(config: Config, logger: Logger = console) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
    max: config.dbPoolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    application_name: 'af-etmart-api',
  });

  // Without this listener, an error on an idle client would crash the process.
  pool.on('error', (error) => {
    logger.error(`Idle PostgreSQL client error: ${error.message}`);
  });

  return pool;
}

export async function checkDatabase(pool: Queryable): Promise<void> {
  await pool.query('SELECT 1');
}
