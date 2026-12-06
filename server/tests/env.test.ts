import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEnv } from '../src/config/env.ts';

test('loads a valid environment with defaults', () => {
  const config = loadEnv({
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_ACCESS_SECRET: 'a-fake-test-secret-of-at-least-32-characters',
  });

  assert.equal(config.port, 3000);
  assert.equal(config.databaseSsl, false);
  assert.equal(config.dbPoolMax, 10);
});

test('rejects invalid values without revealing them', () => {
  const source = { PORT: 'abc', DATABASE_URL: 'http://user:hunter2@host/db' };

  assert.throws(
    () => loadEnv(source),
    (error: unknown) => {
      const message = String(error);
      assert.match(message, /PORT/);
      assert.match(message, /DATABASE_URL/);
      assert.doesNotMatch(message, /hunter2/);
      return true;
    },
  );
});
