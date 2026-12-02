import assert from 'node:assert/strict';
import { request } from '../helpers.ts';
import type { createAuthHarness } from './authHarness.ts';

type Harness = Awaited<ReturnType<typeof createAuthHarness>>;
type Login = { tokens: { accessToken: string } };

export const data = <T>(result: { body: { data?: unknown } }): T => result.body.data as T;

// Small helpers for tests that call the real API.
export function createApiClient(getHarness: () => Harness) {
  const password = 'fake-test-password-1';

  const api = (method: string, path: string, token?: string, body?: unknown) =>
    request(getHarness().app, `/api/v1${path}`, {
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
      password,
    });
    assert.equal(result.status, 201);
    return data<Login>(result).tokens.accessToken;
  }

  async function login(email: string) {
    const result = await api('POST', '/auth/login', undefined, { email, password });
    assert.equal(result.status, 200);
    return data<Login>(result).tokens.accessToken;
  }

  async function makeAdmin() {
    await signUp('admin@example.test');
    await getHarness().pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [
      'admin@example.test',
    ]);
    return login('admin@example.test');
  }

  // Registers, applies, gets approved and returns a token that has the seller role.
  async function makeSeller(admin: string, key: string, businessName = `${key} Business`) {
    const email = `${key}@example.test`;
    const token = await signUp(email);
    const application = await api('POST', '/seller-applications', token, {
      businessName,
      legalName: 'Test Owner',
      businessPhone: '+251900000000',
      businessEmail: 'business@example.test',
      physicalAddress: 'Test Street',
      tinNumber: 'TEST-TIN',
      licenseNumber: 'TEST-LICENSE',
    });
    const { id } = data<{ application: { id: string } }>(application).application;
    const approved = await api('POST', `/admin/seller-applications/${id}/approve`, admin, {});
    assert.equal(approved.status, 200);
    return login(email);
  }

  return { api, signUp, login, makeAdmin, makeSeller };
}
