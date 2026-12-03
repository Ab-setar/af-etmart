import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApiClient } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

let harness: Awaited<ReturnType<typeof createAuthHarness>>;
const { api, signUp } = createApiClient(() => harness);

before(async () => {
  harness = await createAuthHarness();
});
after(() => harness.close());

const setUser = (fields: string) =>
  harness.pool.query(`UPDATE users SET ${fields} WHERE email = 'stale@example.test'`);

test('suspension and role changes apply to an existing access token at once', async () => {
  const token = await signUp('stale@example.test');
  assert.equal((await api('GET', '/auth/me', token)).status, 200);
  assert.equal((await api('GET', '/admin/users', token)).status, 403);

  await setUser(`status = 'suspended'`);
  assert.equal((await api('GET', '/auth/me', token)).status, 401);

  await setUser(`status = 'active', role = 'admin'`);
  assert.equal((await api('GET', '/admin/users', token)).status, 200);

  await setUser(`role = 'customer'`);
  assert.equal((await api('GET', '/admin/users', token)).status, 403);
});
