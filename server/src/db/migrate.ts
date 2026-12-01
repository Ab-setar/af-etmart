import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ClientBase } from 'pg';

const FILE_NAME = /^\d{4}_[a-z0-9_]+\.sql$/;

// Any fixed number works. Every migration run must use the same one.
const LOCK_ID = 4_217_001;

interface Migration {
  name: string;
  sql: string;
  checksum: string;
}

async function readMigrations(directory: string): Promise<Migration[]> {
  const names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  const numbers = new Set<string>();

  for (const name of names) {
    if (!FILE_NAME.test(name)) throw new Error(`Invalid migration file name: ${name}`);

    const number = name.slice(0, 4);
    if (numbers.has(number)) throw new Error(`Duplicate migration number: ${number}`);
    numbers.add(number);
  }

  return Promise.all(
    names.map(async (name) => {
      // Normalise line endings so the checksum is the same on every computer.
      const sql = (await readFile(join(directory, name), 'utf8')).replaceAll('\r\n', '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      return { name, sql, checksum };
    }),
  );
}

// Returns the migrations still to run, after checking that history is intact.
function findPending(migrations: Migration[], applied: Map<string, string>): Migration[] {
  for (const [name, checksum] of applied) {
    const file = migrations.find((migration) => migration.name === name);
    if (!file) throw new Error(`Applied migration is missing: ${name}`);
    if (file.checksum !== checksum) {
      throw new Error(`Applied migration was changed: ${name}. Add a new migration instead.`);
    }
  }

  const pending = migrations.filter((migration) => !applied.has(migration.name));
  const latest = [...applied.keys()].sort().at(-1);
  const late = pending.find((migration) => latest !== undefined && migration.name < latest);
  if (late) throw new Error(`Migration is older than one already applied: ${late.name}`);

  return pending;
}

async function applyMigration(client: ClientBase, migration: Migration): Promise<void> {
  await client.query('BEGIN');
  try {
    await client.query(migration.sql);
    await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [
      migration.name,
      migration.checksum,
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Migration ${migration.name} failed: ${reason}`, { cause: error });
  }
}

/**
 * Applies pending SQL files in order, each in its own transaction.
 * Migration files must not contain BEGIN or COMMIT.
 * There is no rollback: fix a mistake with a new migration.
 */
export async function migrate(client: ClientBase, directory: string): Promise<string[]> {
  const migrations = await readMigrations(directory);

  // A second run waits here until the first one has finished.
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations',
    );
    const pending = findPending(migrations, new Map(rows.map((row) => [row.name, row.checksum])));

    for (const migration of pending) {
      await applyMigration(client, migration);
    }

    return pending.map((migration) => migration.name);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
  }
}
