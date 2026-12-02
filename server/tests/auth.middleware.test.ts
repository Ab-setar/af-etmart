import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { authenticate, requireRole } from '../src/middleware/auth.ts';
import { createErrorHandler } from '../src/middleware/errorHandler.ts';
import { signAccessToken } from '../src/lib/tokens.ts';
import { request, silentLogger } from './helpers.ts';

const secret = 'a-fake-test-secret-of-at-least-32-characters';

const app = express();
app.get('/admin', authenticate(secret), requireRole('admin'), (_req, res) => {
  res.json({ data: { ok: true } });
});
app.use(createErrorHandler(silentLogger));

const call = async (role?: 'customer' | 'admin') => {
  const headers: Record<string, string> = {};
  if (role) {
    const token = await signAccessToken({ userId: '1', role }, { secret, ttlSeconds: 900 });
    headers.authorization = `Bearer ${token}`;
  }
  return request(app, '/admin', { headers });
};

test('roles are enforced: 401 without a token, 403 for the wrong role', async () => {
  assert.equal((await call()).status, 401);
  assert.equal((await call('customer')).status, 403);
  assert.equal((await call('admin')).status, 200);
});
