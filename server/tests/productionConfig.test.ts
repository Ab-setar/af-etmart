import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSecurity } from '../src/config/security.ts';

test('production refuses to start without CORS origins', () => {
  assert.throws(() => loadSecurity({ NODE_ENV: 'production' }), /CORS_ORIGINS/);

  const ready = loadSecurity({
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://app.example.test',
    TRUST_PROXY: '1',
  });
  assert.equal(ready.trustProxy, true);
  assert.deepEqual(ready.corsOrigins, ['https://app.example.test']);

  assert.equal(loadSecurity({ NODE_ENV: 'development' }).corsOrigins.length, 0);
});
