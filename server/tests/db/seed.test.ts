import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafeToSeed, seed } from '../../src/db/seed.ts';
import { withMigratedSchema } from './schema.ts';

test('seeding adds the demo data once', async () => {
  await withMigratedSchema(async (client) => {
    assert.equal(await seed(client, 'not-a-real-hash'), true);
    assert.equal(await seed(client, 'not-a-real-hash'), false);

    const { rows } = await client.query(
      `SELECT (SELECT count(*)::int FROM users) AS users,
              (SELECT count(*)::int FROM products WHERE status = 'active') AS products`,
    );
    assert.deepEqual(rows[0], { users: 3, products: 3 });
  });
});

test('seeding is refused in production and on remote databases', () => {
  const local = 'postgresql://u:p@localhost:5432/db';
  const remote = 'postgresql://u:p@db.example.test:5432/db';

  assert.doesNotThrow(() => assertSafeToSeed('development', local));
  assert.throws(() => assertSafeToSeed('production', local), /production/);
  assert.throws(() => assertSafeToSeed('development', remote), /local/);
});
