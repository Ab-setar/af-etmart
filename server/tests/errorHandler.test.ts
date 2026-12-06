import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { createErrorHandler } from '../src/middleware/errorHandler.ts';
import { request, silentLogger } from './helpers.ts';

function appThatThrows(error: Error) {
  const app = express();
  app.get('/', async () => {
    throw error;
  });
  app.use(createErrorHandler(silentLogger));
  return app;
}

test('unexpected errors return a generic 500', async () => {
  const { status, body } = await request(appThatThrows(new Error('secret detail')), '/');

  assert.equal(status, 500);
  assert.equal(body.error.code, 'INTERNAL_ERROR');
  assert.doesNotMatch(JSON.stringify(body), /secret detail/);
});

test('unique violations return 409', async () => {
  const error = Object.assign(new Error('duplicate'), { code: '23505' });
  const { status, body } = await request(appThatThrows(error), '/');

  assert.equal(status, 409);
  assert.equal(body.error.code, 'CONFLICT');
});
