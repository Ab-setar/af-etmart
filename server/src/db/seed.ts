import type { ClientBase } from 'pg';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// Demo accounts share one password, so they must never reach a real database.
export function assertSafeToSeed(nodeEnv: string, databaseUrl: string): void {
  const url = new URL(databaseUrl);

  if (nodeEnv === 'production') throw new Error('Seeding is not allowed in production');
  if (!LOCAL_HOSTS.includes(url.hostname) || url.searchParams.has('host')) {
    throw new Error('Seeding is allowed only on a local database');
  }
}

async function insertId(client: ClientBase, sql: string, values: unknown[]): Promise<string> {
  const { rows } = await client.query<{ id: string }>(`${sql} RETURNING id`, values);
  const id = rows[0]?.id;
  if (!id) throw new Error('Insert returned no id');
  return id;
}

const addUser = (client: ClientBase, name: string, role: string, passwordHash: string) =>
  insertId(
    client,
    'INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, $4)',
    [`Demo ${name}`, `${name.toLowerCase()}@example.test`, passwordHash, role],
  );

async function insertDemoData(client: ClientBase, passwordHash: string): Promise<void> {
  const adminId = await addUser(client, 'Admin', 'admin', passwordHash);
  const sellerUserId = await addUser(client, 'Seller', 'seller', passwordHash);
  const customerId = await addUser(client, 'Customer', 'customer', passwordHash);

  await client.query(
    `INSERT INTO addresses (user_id, recipient_name, phone, city, landmark, is_default)
     VALUES ($1, 'Demo Customer', '+251900000000', 'Demo City', 'Demo landmark', true)`,
    [customerId],
  );

  const applicationId = await insertId(
    client,
    `INSERT INTO seller_applications (user_id, business_name, legal_name, business_phone,
       business_email, physical_address, tin_number, license_number,
       status, reviewed_by, reviewed_at)
     VALUES ($1, 'Demo Business', 'Demo Seller', '+251900000000', 'business@example.test',
       'Demo Street', 'DEMO-TIN', 'DEMO-LICENSE', 'approved', $2, now())`,
    [sellerUserId, adminId],
  );

  const storeId = await insertId(
    client,
    `INSERT INTO seller_profiles (user_id, application_id, store_name, slug, public_phone,
       physical_address, legal_name, tin_number, license_number, delivery_fee_santim)
     VALUES ($1, $2, 'Demo Store', 'demo-store', '+251900000000',
       'Demo Street', 'Demo Seller', 'DEMO-TIN', 'DEMO-LICENSE', 5000)`,
    [sellerUserId, applicationId],
  );

  const food = await insertId(client, 'INSERT INTO categories (name, slug) VALUES ($1, $2)', [
    'Food',
    'food',
  ]);
  const clothing = await insertId(client, 'INSERT INTO categories (name, slug) VALUES ($1, $2)', [
    'Clothing',
    'clothing',
  ]);

  // Prices are in santim: 45000 is 450.00 birr.
  const products: [string, string, string, number, number][] = [
    [food, 'Demo Coffee 500g', 'demo-coffee-500g', 45000, 20],
    [food, 'Demo Honey 1kg', 'demo-honey-1kg', 60000, 10],
    [clothing, 'Demo Cotton Scarf', 'demo-cotton-scarf', 35000, 1],
  ];

  for (const [categoryId, name, slug, price, stock] of products) {
    await client.query(
      `INSERT INTO products (seller_id, category_id, name, slug, description,
         price_santim, stock_quantity, status)
       VALUES ($1, $2, $3, $4, 'Fake product for development', $5, $6, 'active')`,
      [storeId, categoryId, name, slug, price, stock],
    );
  }
}

// Returns false when the demo data already exists. Everything is added or nothing.
export async function seed(client: ClientBase, passwordHash: string): Promise<boolean> {
  await client.query('BEGIN');
  try {
    const { rows } = await client.query(
      "SELECT 1 FROM users WHERE lower(email) = 'admin@example.test'",
    );
    const isNew = rows.length === 0;
    if (isNew) await insertDemoData(client, passwordHash);

    await client.query('COMMIT');
    return isNew;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
