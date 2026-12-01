import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';
import type { Queryable } from '../src/db/pool.ts';
import { jsonPost, request, silentLogger } from './helpers.ts';

const workingPool: Queryable = { query: async () => ({ rows: [] }) };
const brokenPool: Queryable = {
  query: async () => {
    throw new Error('simulated outage');
  },
};
const buildApp = (pool = workingPool) => createApp({ pool, logger: silentLogger });

test('health returns 200 when the database responds', async () => {
  const { status, body } = await request(buildApp(), '/api/v1/health');

  assert.equal(status, 200);
  assert.deepEqual(body, { data: { status: 'ok', database: 'up' } });
});

test('health returns 503 without leaking the database error', async () => {
  const { status, body } = await request(buildApp(brokenPool), '/api/v1/health');

  assert.equal(status, 503);
  assert.equal(body.error.code, 'SERVICE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(body), /simulated outage/);
});

test('unknown routes return 404 with a matching request ID', async () => {
  const { status, headers, body } = await request(buildApp(), '/api/v1/nothing');

  assert.equal(status, 404);
  assert.equal(body.error.code, 'NOT_FOUND');
  assert.equal(body.error.requestId, headers.get('x-request-id'));
});

test('responses include security headers', async () => {
  const { headers } = await request(buildApp(), '/api/v1/health');

  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.ok(headers.get('content-security-policy'));
  assert.equal(headers.get('x-powered-by'), null);
});

test('invalid JSON returns 400', async () => {
  const { status, body } = await request(buildApp(), '/api/v1/health', jsonPost('{bad'));

  assert.equal(status, 400);
  assert.equal(body.error.code, 'INVALID_JSON');
});
