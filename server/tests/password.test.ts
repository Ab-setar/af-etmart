import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../src/lib/password.ts';

test('passwords are hashed with Argon2id and verified', async () => {
  const first = await hashPassword('fake-test-password');
  const second = await hashPassword('fake-test-password');

  assert.match(first, /^\$argon2id\$/);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(first, 'fake-test-password'), true);
  assert.equal(await verifyPassword(first, 'wrong-password'), false);
});
