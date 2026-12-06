import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { z } from 'zod';
import { createErrorHandler } from '../src/middleware/errorHandler.ts';
import { validate } from '../src/middleware/validate.ts';
import { jsonPost, request, silentLogger } from './helpers.ts';

const app = express();
app.use(express.json());
app.post(
  '/items/:id',
  validate({
    params: z.strictObject({ id: z.coerce.number().int().positive() }),
    body: z.strictObject({ name: z.string().min(1) }),
  }),
  (req, res) => {
    res.json({ data: req.validated });
  },
);
app.use(createErrorHandler(silentLogger));

test('valid input is converted and passed on', async () => {
  const { status, body } = await request(app, '/items/5', jsonPost('{"name":"Coffee"}'));

  assert.equal(status, 200);
  assert.deepEqual(body.data, { params: { id: 5 }, body: { name: 'Coffee' } });
});

test('unknown fields are rejected', async () => {
  const input = '{"name":"Coffee","role":"admin"}';
  const { status, body } = await request(app, '/items/5', jsonPost(input));

  assert.equal(status, 422);
  assert.match(body.error.details?.[0]?.message ?? '', /role/);
});
