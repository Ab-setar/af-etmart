import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Client } from 'pg';
import { withMigratedSchema } from './schema.ts';

// Fake data only. The password hash is a placeholder that cannot be used to log in.
async function addUser(client: Client, overrides: Record<string, string> = {}) {
  const user = {
    full_name: 'Test User',
    email: 'user@example.test',
    password_hash: 'not-a-real-hash',
    ...overrides,
  };
  const columns = Object.keys(user);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const { rows } = await client.query(
    `INSERT INTO users (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
    Object.values(user),
  );
  return rows[0];
}

const addAddress = (client: Client, userId: string, isDefault: boolean) =>
  client.query(
    `INSERT INTO addresses (user_id, recipient_name, phone, city, landmark, is_default)
     VALUES ($1, 'Test User', '+251900000000', 'Test City', 'Near the test school', $2)`,
    [userId, isDefault],
  );

const addToken = (client: Client, userId: string, hash: string, lifetime = '1 day') =>
  client.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES ($1, gen_random_uuid(), $2, now() + $3::interval)`,
    [userId, hash, lifetime],
  );

test('new users are active customers', async () => {
  await withMigratedSchema(async (client) => {
    const user = await addUser(client);

    assert.equal(user.role, 'customer');
    assert.equal(user.status, 'active');
  });
});

test('email is unique regardless of letter case', async () => {
  await withMigratedSchema(async (client) => {
    await addUser(client);

    await assert.rejects(addUser(client, { email: 'USER@example.test' }), {
      constraint: 'users_email_lower_key',
    });
  });
});

test('invalid user values are rejected', async () => {
  await withMigratedSchema(async (client) => {
    const cases: [Record<string, string>, string][] = [
      [{ full_name: '   ' }, 'users_full_name_check'],
      [{ email: 'not-an-email' }, 'users_email_check'],
      [{ phone: '0900000000' }, 'users_phone_check'],
      [{ role: 'owner' }, 'users_role_check'],
      [{ status: 'deleted' }, 'users_status_check'],
    ];

    for (const [values, constraint] of cases) {
      await assert.rejects(addUser(client, values), { constraint });
    }
  });
});

test('refresh tokens are unique, expire later and go with their user', async () => {
  await withMigratedSchema(async (client) => {
    const user = await addUser(client);
    await addToken(client, user.id, 'hash-1');

    await assert.rejects(addToken(client, user.id, 'hash-1'), {
      constraint: 'refresh_tokens_token_hash_key',
    });
    await assert.rejects(addToken(client, user.id, 'hash-2', '-1 day'), {
      constraint: 'refresh_tokens_expiry_check',
    });

    await client.query('DELETE FROM users WHERE id = $1', [user.id]);
    const { rows } = await client.query('SELECT count(*)::int AS total FROM refresh_tokens');
    assert.equal(rows[0].total, 0);
  });
});

test('a user has one default address and cannot be deleted while it exists', async () => {
  await withMigratedSchema(async (client) => {
    const user = await addUser(client);
    await addAddress(client, user.id, true);
    await addAddress(client, user.id, false);

    await assert.rejects(addAddress(client, user.id, true), {
      constraint: 'addresses_one_default_per_user_key',
    });
    await assert.rejects(client.query('DELETE FROM users WHERE id = $1', [user.id]), {
      code: '23503',
    });
  });
});

test('updating a row refreshes updated_at', async () => {
  await withMigratedSchema(async (client) => {
    const user = await addUser(client);

    const { rows } = await client.query(
      `UPDATE users SET full_name = 'New Name' WHERE id = $1
       RETURNING updated_at > created_at AS refreshed`,
      [user.id],
    );
    assert.equal(rows[0].refreshed, true);
  });
});
