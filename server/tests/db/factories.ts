import type { Client } from 'pg';

// Table and column names come from test code only, never from user input.
export async function insert(client: Client, table: string, values: Record<string, unknown>) {
  const columns = Object.keys(values);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const { rows } = await client.query(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
    Object.values(values),
  );
  return rows[0];
}

// Fake data only. The password hash cannot be used to log in.
export const addUser = (client: Client, email: string, role = 'customer') =>
  insert(client, 'users', {
    full_name: 'Test User',
    email,
    password_hash: 'not-a-real-hash',
    role,
  });

export const addApplication = (
  client: Client,
  userId: string,
  overrides: Record<string, unknown> = {},
) =>
  insert(client, 'seller_applications', {
    user_id: userId,
    business_name: 'Test Business',
    legal_name: 'Test Owner',
    business_phone: '+251900000000',
    business_email: 'business@example.test',
    physical_address: 'Test Street',
    tin_number: 'TEST-TIN',
    license_number: 'TEST-LICENSE',
    ...overrides,
  });

export const addStore = (
  client: Client,
  userId: string,
  applicationId: string,
  overrides: Record<string, unknown> = {},
) =>
  insert(client, 'seller_profiles', {
    user_id: userId,
    application_id: applicationId,
    store_name: 'Test Store',
    slug: 'test-store',
    public_phone: '+251900000000',
    physical_address: 'Test Street',
    legal_name: 'Test Owner',
    tin_number: 'TEST-TIN',
    license_number: 'TEST-LICENSE',
    ...overrides,
  });
