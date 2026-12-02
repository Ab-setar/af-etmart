import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Express } from 'express';
import { request } from '../helpers.ts';
import { createAuthHarness } from './authHarness.ts';

const PASSWORD = 'fake-test-password-1';

type Harness = Awaited<ReturnType<typeof createAuthHarness>>;
type Data = { tokens: { accessToken: string } };

let harness: Harness;
let app: Express;
let admin: string;

const api = (method: string, path: string, token?: string, body?: unknown) =>
  request(app, `/api/v1${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function signUp(email: string) {
  const result = await api('POST', '/auth/register', undefined, {
    fullName: 'Test User',
    email,
    password: PASSWORD,
  });
  assert.equal(result.status, 201);
  return (result.body.data as Data).tokens.accessToken;
}

async function login(email: string) {
  const result = await api('POST', '/auth/login', undefined, { email, password: PASSWORD });
  assert.equal(result.status, 200);
  return (result.body.data as Data).tokens.accessToken;
}

const applicationBody = (overrides: Record<string, unknown> = {}) => ({
  businessName: 'Test Business',
  legalName: 'Test Owner',
  businessPhone: '+251900000000',
  businessEmail: 'business@example.test',
  physicalAddress: 'Test Street',
  tinNumber: 'TEST-TIN',
  licenseNumber: 'TEST-LICENSE',
  ...overrides,
});

const apply = (token: string, overrides: Record<string, unknown> = {}) =>
  api('POST', '/seller-applications', token, applicationBody(overrides));

const idOf = (result: Awaited<ReturnType<typeof apply>>) =>
  (result.body.data as { application: { id: string } }).application.id;

const review = (id: string, action: 'approve' | 'reject', body: unknown = {}) =>
  api('POST', `/admin/seller-applications/${id}/${action}`, admin, body);

before(async () => {
  harness = await createAuthHarness();
  app = harness.app;

  await signUp('admin@example.test');
  await harness.pool.query("UPDATE users SET role = 'admin' WHERE email = 'admin@example.test'");
  admin = await login('admin@example.test');
});
after(() => harness.close());

test('a customer can have only one open application', async () => {
  const token = await signUp('apply@example.test');

  const first = await apply(token);
  assert.equal(first.status, 201);
  assert.equal((first.body.data as { application: { status: string } }).application.status, 'pending');

  const second = await apply(token);
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, 'APPLICATION_EXISTS');

  const mine = await api('GET', '/seller-applications/mine', token);
  assert.equal((mine.body.data as { applications: unknown[] }).applications.length, 1);
});

test('application input is validated', async () => {
  const token = await signUp('invalid@example.test');

  assert.equal((await apply(token, { businessPhone: '0900' })).status, 422);
  assert.equal((await apply(token, { status: 'approved' })).status, 422);
});

test('only admins can review applications', async () => {
  const token = await signUp('notadmin@example.test');
  const id = idOf(await apply(token));

  assert.equal((await api('POST', `/admin/seller-applications/${id}/approve`, token, {})).status, 403);
  assert.equal((await api('GET', '/admin/seller-applications')).status, 401);
});

test('approval creates the store, makes the user a seller and writes an audit log', async () => {
  const token = await signUp('approve@example.test');
  const id = idOf(await apply(token, { businessName: 'Approve Business' }));

  const approved = await review(id, 'approve');
  assert.equal(approved.status, 200);

  const { rows } = await harness.pool.query(
    `SELECT (SELECT role FROM users WHERE email = 'approve@example.test') AS role,
            (SELECT store_name FROM seller_profiles WHERE application_id = $1) AS store_name,
            (SELECT count(*)::int FROM audit_logs
              WHERE target_id = $1 AND action = 'seller_application.approve') AS audits`,
    [id],
  );
  assert.deepEqual(rows[0], { role: 'seller', store_name: 'Approve Business', audits: 1 });

  const again = await review(id, 'approve');
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ALREADY_REVIEWED');

  // Sellers cannot apply again.
  const sellerToken = await login('approve@example.test');
  assert.equal((await apply(sellerToken)).status, 403);
});

test('rejection needs a reason and lets the user apply again', async () => {
  const token = await signUp('reject@example.test');
  const id = idOf(await apply(token));

  assert.equal((await review(id, 'reject', {})).status, 422);
  assert.equal((await review(id, 'reject', { reason: 'Unreadable license' })).status, 200);
  assert.equal((await apply(token)).status, 201);
});

test('a taken store name keeps the application pending until a new name is given', async () => {
  const first = idOf(await apply(await signUp('same1@example.test'), { businessName: 'Same Name' }));
  const second = idOf(await apply(await signUp('same2@example.test'), { businessName: 'Same Name' }));

  assert.equal((await review(first, 'approve')).status, 200);

  const taken = await review(second, 'approve');
  assert.equal(taken.status, 409);
  assert.equal(taken.body.error.code, 'STORE_NAME_TAKEN');

  const { rows } = await harness.pool.query('SELECT status FROM seller_applications WHERE id = $1', [
    second,
  ]);
  assert.equal(rows[0].status, 'pending');

  assert.equal((await review(second, 'approve', { storeName: 'Other Name' })).status, 200);
});

test('admins can list applications by status, with limits', async () => {
  await apply(await signUp('listed@example.test'));

  const pending = await api('GET', '/admin/seller-applications?status=pending&limit=1', admin);
  const applications = (pending.body.data as { applications: { status: string }[] }).applications;
  assert.equal(pending.status, 200);
  assert.ok(applications.length <= 1);
  assert.ok(applications.every((application) => application.status === 'pending'));

  assert.equal((await api('GET', '/admin/seller-applications?limit=1000', admin)).status, 422);
});

test('users can update their name but not their role', async () => {
  const token = await signUp('profile@example.test');

  const updated = await api('PATCH', '/users/me', token, { fullName: 'New Name' });
  assert.equal(updated.status, 200);
  assert.equal((updated.body.data as { user: { fullName: string } }).user.fullName, 'New Name');

  assert.equal((await api('PATCH', '/users/me', token, { role: 'admin' })).status, 422);
  assert.equal((await api('PATCH', '/users/me', token, {})).status, 422);
});
