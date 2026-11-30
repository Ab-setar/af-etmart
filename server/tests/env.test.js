import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEnv } from '../src/config/env.js';

test('loads a valid environment with defaults', () => {
  const config = loadEnv({ DATABASE_URL: 'postgresql://u:p@localhost:5432/db' });

  assert.equal(config.port, 3000);
  assert.equal(config.databaseSsl, false);
  assert.equal(config.dbPoolMax, 10);
});

test('rejects invalid values without revealing them', () => {
  const source = { PORT: 'abc', DATABASE_URL: 'http://user:hunter2@host/db' };

  assert.throws(
    () => loadEnv(source),
    (error) => {
      assert.match(error.message, /PORT/);
      assert.match(error.message, /DATABASE_URL/);
      assert.doesNotMatch(error.message, /hunter2/);
      return true;
    },
  );
});
