import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from '../src/lib/tokens.ts';

const secret = 'a-fake-test-secret-of-at-least-32-characters';
const settings = { secret, ttlSeconds: 900 };

test('an access token carries the user and role', async () => {
  const token = await signAccessToken({ userId: '7', role: 'seller' }, settings);

  assert.deepEqual(await verifyAccessToken(token, secret), { userId: '7', role: 'seller' });
});

test('wrong secret, tampered and expired tokens are rejected', async () => {
  const token = await signAccessToken({ userId: '7', role: 'customer' }, settings);
  const [header, , signature] = token.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ sub: '7', role: 'admin', iss: 'af-etmart', aud: 'af-etmart-api' }),
  ).toString('base64url');
  const expired = await signAccessToken(
    { userId: '7', role: 'customer' },
    { secret, ttlSeconds: -60 },
  );

  await assert.rejects(verifyAccessToken(token, `${secret}-other`));
  await assert.rejects(verifyAccessToken(`${header}.${forgedPayload}.${signature}`, secret));
  await assert.rejects(verifyAccessToken(expired, secret));
  await assert.rejects(verifyAccessToken('not-a-token', secret));
});

test('refresh tokens are random and stored only as hashes', () => {
  const first = createRefreshToken();
  const second = createRefreshToken();

  assert.notEqual(first.token, second.token);
  assert.equal(first.hash, hashRefreshToken(first.token));
  assert.notEqual(first.hash, first.token);
  assert.equal(first.hash.length, 64);
});
