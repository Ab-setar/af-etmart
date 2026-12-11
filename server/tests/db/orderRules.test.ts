import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { expireStaleOrders } from '../../src/modules/fulfilment/service.ts';
import { createApiClient, data } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

let harness: Awaited<ReturnType<typeof createAuthHarness>>;
const { api, signUp, makeAdmin, makeSeller } = createApiClient(() => harness);
let admin: string;
let seller: string;
let categoryId: string;

before(async () => {
  harness = await createAuthHarness();
  admin = await makeAdmin();
  seller = await makeSeller(admin, 'rules-seller');
  categoryId = data<{ category: { id: string } }>(
    await api('POST', '/admin/categories', admin, { name: 'Food' }),
  ).category.id;
});
after(() => harness.close());

async function newProduct() {
  const created = await api('POST', '/seller/products', seller, {
    categoryId,
    name: 'Rule Item',
    description: 'Fake product for tests',
    priceSantim: 45000,
    stockQuantity: 5,
  });
  assert.equal(created.status, 201);
  const { id } = data<{ product: { id: string } }>(created).product;
  await api('PATCH', `/seller/products/${id}`, seller, { status: 'active' });
  return id;
}

async function customer(key: string) {
  const token = await signUp(`${key}@example.test`);
  const result = await api('POST', '/addresses', token, {
    recipientName: 'Test User',
    phone: '+251900000000',
    city: 'Addis Ababa',
    landmark: 'Near the test school',
  });
  assert.equal(result.status, 201);
  return { token, addressId: data<{ address: { id: string } }>(result).address.id };
}

const add = (token: string, productId: string, quantity: number) =>
  api('POST', '/cart/items', token, { productId, quantity });

async function place(token: string, addressId: string) {
  const cart = data<{ cart: { totals: { totalSantim: number } } }>(await api('GET', '/cart', token));
  return api('POST', '/orders', token, {
    addressId,
    idempotencyKey: randomUUID(),
    expectedTotalSantim: cart.cart.totals.totalSantim,
  });
}

const stockOf = async (productId: string) => {
  const { rows } = await harness.pool.query('SELECT stock_quantity FROM products WHERE id = $1', [
    productId,
  ]);
  return rows[0].stock_quantity as number;
};

test('suspending a seller account also suspends the store, and reactivating the user leaves it closed', async () => {
  await makeSeller(admin, 'rules-suspend');
  const { rows: users } = await harness.pool.query('SELECT id FROM users WHERE email = $1', [
    'rules-suspend@example.test',
  ]);
  const userId = users[0].id as string;
  const storeStatus = async () =>
    (await harness.pool.query('SELECT status FROM seller_profiles WHERE user_id = $1', [userId]))
      .rows[0].status as string;

  assert.equal(await storeStatus(), 'active');
  const suspended = await api('POST', `/admin/users/${userId}/suspend`, admin, {
    reason: 'Test suspension',
  });
  assert.equal(suspended.status, 200);
  assert.equal(await storeStatus(), 'suspended');
  const audit = await harness.pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE action = 'store.suspend'",
  );
  assert.equal(audit.rows[0].n, 1);

  const reactivated = await api('POST', `/admin/users/${userId}/reactivate`, admin);
  assert.equal(reactivated.status, 200);
  assert.equal(await storeStatus(), 'suspended');
});

test('unconfirmed orders expire after 48 hours, once, and the stock comes back', async () => {
  const { token, addressId } = await customer('rules-expiry');
  const productId = await newProduct();
  await add(token, productId, 2);
  assert.equal((await place(token, addressId)).status, 201);
  assert.equal(await stockOf(productId), 3);

  // A fresh order is left alone.
  assert.equal(await expireStaleOrders(harness.pool, 48), 0);
  assert.equal(await stockOf(productId), 3);

  await harness.pool.query(
    "UPDATE seller_orders SET created_at = now() - interval '49 hours' WHERE status = 'pending'",
  );
  assert.equal(await expireStaleOrders(harness.pool, 48), 1);
  assert.equal(await stockOf(productId), 5);

  const part = (await harness.pool.query('SELECT status, status_reason FROM seller_orders')).rows[0];
  assert.equal(part.status, 'cancelled');
  assert.match(part.status_reason, /48 hours/);
  const history = await harness.pool.query(
    "SELECT changed_by FROM order_status_history WHERE to_status = 'cancelled'",
  );
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].changed_by, null);

  // Running it again changes nothing, so stock cannot come back twice.
  assert.equal(await expireStaleOrders(harness.pool, 48), 0);
  assert.equal(await stockOf(productId), 5);

  // A confirmed order is never expired, however old it is.
  await add(token, productId, 1);
  assert.equal((await place(token, addressId)).status, 201);
  await harness.pool.query(
    "UPDATE seller_orders SET status = 'confirmed', created_at = now() - interval '49 hours' WHERE status = 'pending'",
  );
  assert.equal(await expireStaleOrders(harness.pool, 48), 0);
  assert.equal(await stockOf(productId), 4);
});

test('a customer can have at most 5 orders waiting for confirmation', async () => {
  const { token, addressId } = await customer('rules-cap');
  for (let index = 0; index < 5; index += 1) {
    await add(token, await newProduct(), 1);
    assert.equal((await place(token, addressId)).status, 201);
  }

  const sixth = await newProduct();
  await add(token, sixth, 1);
  const refused = await place(token, addressId);
  assert.equal(refused.status, 409);
  assert.equal(await stockOf(sixth), 5);
});
