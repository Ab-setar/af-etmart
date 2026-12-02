import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Express } from 'express';
import { request } from '../helpers.ts';
import { createAuthHarness } from './authHarness.ts';

const PASSWORD = 'fake-test-password-1';
const BASE = '/api/v1/auth';

type Tokens = { accessToken: string; refreshToken: string };
type Harness = Awaited<ReturnType<typeof createAuthHarness>>;

let harness: Harness;
let app: Express;

before(async () => {
  harness = await createAuthHarness();
  app = harness.app;
});
after(() => harness.close());

const post = (path: string, body: unknown) =>
  request(app, `${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const me = (token: string) =>
  request(app, `${BASE}/me`, { headers: { authorization: `Bearer ${token}` } });

async function signUp(email: string): Promise<Tokens> {
  const { status, body } = await post('/register', {
    fullName: 'Test User',
    email,
    password: PASSWORD,
  });
  assert.equal(status, 201);
  return (body.data as { tokens: Tokens }).tokens;
}

test('registration creates a customer and never returns the password', async () => {
  const { status, body } = await post('/register', {
    fullName: 'Test User',
    email: 'Register@Example.test',
    password: PASSWORD,
  });

  assert.equal(status, 201);
  const data = body.data as { user: { role: string; email: string } };
  assert.equal(data.user.role, 'customer');
  assert.equal(data.user.email, 'register@example.test');
  assert.doesNotMatch(JSON.stringify(body), /password|argon2/i);
});

test('a client cannot choose its own role', async () => {
  const { status, body } = await post('/register', {
    fullName: 'Test User',
    email: 'role@example.test',
    password: PASSWORD,
    role: 'admin',
  });

  assert.equal(status, 422);
  assert.match(JSON.stringify(body.error.details), /role/);
});

test('an email cannot be registered twice, whatever its letter case', async () => {
  await signUp('twice@example.test');

  const { status, body } = await post('/register', {
    fullName: 'Test User',
    email: 'TWICE@example.test',
    password: PASSWORD,
  });

  assert.equal(status, 409);
  assert.equal(body.error.code, 'ACCOUNT_EXISTS');
});

test('login succeeds, and failures look the same for every cause', async () => {
  await signUp('login@example.test');

  const good = await post('/login', { email: 'LOGIN@example.test', password: PASSWORD });
  const wrongPassword = await post('/login', { email: 'login@example.test', password: 'wrong' });
  const unknownEmail = await post('/login', { email: 'nobody@example.test', password: PASSWORD });

  assert.equal(good.status, 200);
  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(
    { ...unknownEmail.body.error, requestId: undefined },
    { ...wrongPassword.body.error, requestId: undefined },
  );
});

test('suspended users cannot log in', async () => {
  await signUp('suspended@example.test');
  await harness.pool.query("UPDATE users SET status = 'suspended' WHERE email = $1", [
    'suspended@example.test',
  ]);

  const { status } = await post('/login', { email: 'suspended@example.test', password: PASSWORD });

  assert.equal(status, 401);
});

test('/me needs a valid access token', async () => {
  const tokens = await signUp('me@example.test');

  const ok = await me(tokens.accessToken);
  assert.equal(ok.status, 200);
  assert.equal((ok.body.data as { user: { email: string } }).user.email, 'me@example.test');

  assert.equal((await request(app, `${BASE}/me`)).status, 401);
  assert.equal((await me(`${tokens.accessToken}x`)).status, 401);
  assert.equal((await me(tokens.refreshToken)).status, 401);
});

test('refresh rotates tokens, and reusing an old one revokes the family', async () => {
  const first = await signUp('rotate@example.test');

  const second = await post('/refresh', { refreshToken: first.refreshToken });
  assert.equal(second.status, 200);
  const next = (second.body.data as { tokens: Tokens }).tokens;
  assert.notEqual(next.refreshToken, first.refreshToken);

  const reuse = await post('/refresh', { refreshToken: first.refreshToken });
  assert.equal(reuse.status, 401);

  // The new token belonged to the same family, so it is revoked too.
  const afterReuse = await post('/refresh', { refreshToken: next.refreshToken });
  assert.equal(afterReuse.status, 401);
});

test('logout revokes the refresh token', async () => {
  const tokens = await signUp('logout@example.test');

  const out = await post('/logout', { refreshToken: tokens.refreshToken });
  assert.equal(out.status, 200);

  const after = await post('/refresh', { refreshToken: tokens.refreshToken });
  assert.equal(after.status, 401);
});

test('two refreshes with the same token succeed only once', async () => {
  const tokens = await signUp('race@example.test');

  const results = await Promise.all([
    post('/refresh', { refreshToken: tokens.refreshToken }),
    post('/refresh', { refreshToken: tokens.refreshToken }),
  ]);

  assert.deepEqual(results.map((result) => result.status).sort(), [200, 401]);
});

test('an expired refresh token is rejected', async () => {
  const tokens = await signUp('expired@example.test');
  await harness.pool.query(
    `UPDATE refresh_tokens
     SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day'
     WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
    ['expired@example.test'],
  );

  const { status } = await post('/refresh', { refreshToken: tokens.refreshToken });

  assert.equal(status, 401);
});

test('a suspended user cannot refresh', async () => {
  const tokens = await signUp('suspended-refresh@example.test');
  await harness.pool.query("UPDATE users SET status = 'suspended' WHERE email = $1", [
    'suspended-refresh@example.test',
  ]);

  const { status } = await post('/refresh', { refreshToken: tokens.refreshToken });

  assert.equal(status, 401);
});
