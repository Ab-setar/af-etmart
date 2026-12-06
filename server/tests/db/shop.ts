import type { Client } from 'pg';
import { addApplication, addStore, addUser, insert } from './factories.ts';

export const addProduct = (
  client: Client,
  sellerId: string,
  categoryId: string,
  overrides: Record<string, unknown> = {},
) =>
  insert(client, 'products', {
    seller_id: sellerId,
    category_id: categoryId,
    name: 'Test Coffee',
    slug: 'test-coffee',
    description: 'Fake product for tests',
    price_santim: 5000,
    ...overrides,
  });

export async function addSeller(client: Client, key: string, adminId: string) {
  const user = await addUser(client, `${key}@example.test`, 'seller');
  const application = await addApplication(client, user.id, {
    status: 'approved',
    reviewed_by: adminId,
    reviewed_at: new Date(),
  });
  return addStore(client, user.id, application.id, { store_name: key, slug: key });
}

// One admin, one customer, one store, one category and one product.
export async function setupShop(client: Client) {
  const admin = await addUser(client, 'admin@example.test', 'admin');
  const customer = await addUser(client, 'customer@example.test');
  const store = await addSeller(client, 'first-store', admin.id);
  const category = await insert(client, 'categories', { name: 'Food', slug: 'food' });
  const product = await addProduct(client, store.id, category.id);
  return { admin, customer, store, category, product };
}
