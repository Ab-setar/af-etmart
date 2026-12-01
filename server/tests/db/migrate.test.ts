import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import type { Client } from 'pg';
import { migrate } from '../../src/db/migrate.ts';

const url = process.env.TEST_DATABASE_URL;

// Refuse to run against anything that is not clearly a test database.
if (!url || !new URL(url).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
}

interface Context {
  connect(): Promise<Client>;
  directory: string;
  write(name: string, sql: string): Promise<void>;
}

// Each test gets its own empty schema and migration folder, removed afterwards.
async function withSandbox(run: (context: Context) => Promise<void>) {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const directory = await mkdtemp(join(tmpdir(), 'migrations-'));
  const clients: Client[] = [];

  const connect = async () => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    clients.push(client);
    await client.query(`SET search_path TO ${schema}`);
    return client;
  };
  const write = (name: string, sql: string) => writeFile(join(directory, name), sql);

  const admin = await connect();
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await run({ connect, directory, write });
  } finally {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await Promise.all(clients.map((client) => client.end()));
    await rm(directory, { recursive: true, force: true });
  }
}

test('applies migrations in order, only once', async () => {
  await withSandbox(async ({ connect, directory, write }) => {
    await write('0002_add_row.sql', 'INSERT INTO items (id) VALUES (1);');
    await write('0001_create_items.sql', 'CREATE TABLE items (id INT PRIMARY KEY);');
    const client = await connect();

    assert.deepEqual(await migrate(client, directory), [
      '0001_create_items.sql',
      '0002_add_row.sql',
    ]);
    assert.deepEqual(await migrate(client, directory), []);
  });
});

test('a failed migration leaves nothing behind', async () => {
  await withSandbox(async ({ connect, directory, write }) => {
    await write('0001_create_items.sql', 'CREATE TABLE items (id INT);');
    await write('0002_broken.sql', 'CREATE TABLE half_done (id INT); SELECT 1 / 0;');
    const client = await connect();

    await assert.rejects(migrate(client, directory), /0002_broken\.sql failed/);

    const { rows } = await client.query(
      `SELECT to_regclass('half_done') AS half_done,
              (SELECT count(*)::int FROM schema_migrations) AS applied`,
    );
    assert.deepEqual(rows[0], { half_done: null, applied: 1 });
  });
});

test('rejects a changed migration', async () => {
  await withSandbox(async ({ connect, directory, write }) => {
    await write('0001_create_items.sql', 'CREATE TABLE items (id INT);');
    const client = await connect();
    await migrate(client, directory);

    await write('0001_create_items.sql', 'CREATE TABLE items (id BIGINT);');

    await assert.rejects(migrate(client, directory), /was changed/);
  });
});

test('rejects a migration older than one already applied', async () => {
  await withSandbox(async ({ connect, directory, write }) => {
    await write('0002_second.sql', 'SELECT 1;');
    const client = await connect();
    await migrate(client, directory);

    await write('0001_first.sql', 'SELECT 1;');

    await assert.rejects(migrate(client, directory), /older than/);
  });
});

test('two runs at the same time apply each migration once', async () => {
  await withSandbox(async ({ connect, directory, write }) => {
    await write('0001_slow.sql', 'SELECT pg_sleep(0.3); CREATE TABLE items (id INT);');
    const [first, second] = await Promise.all([connect(), connect()]);

    const results = await Promise.all([
      migrate(first, directory),
      migrate(second, directory),
    ]);

    assert.deepEqual(results.flat(), ['0001_slow.sql']);
  });
});
