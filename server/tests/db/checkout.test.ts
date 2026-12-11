import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApiClient, data } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

type Order = {
  id: string;
  orderNumber: string;
  paymentMethod: string;
  itemsTotalSantim: number;
  deliveryTotalSantim: number;
  totalSantim: number;
  sellerOrders: {
    status: string;
    store: { storeName: string };
    items: { productName: string; unitPriceSantim: number; quantity: number }[];
    history: unknown[];
  }[];
};

let harness: Awaited<ReturnType<typeof createAuthHarness>>;
const { api, signUp, makeAdmin, makeSeller } = createApiClient(() => harness);
let admin: string;
let sellerA: string;
let sellerB: string;
let categoryId: string;

before(async () => {
  harness = await createAuthHarness();
  admin = await makeAdmin();
  sellerA = await makeSeller(admin, 'orders-a');
  sellerB = await makeSeller(admin, 'orders-b');
  await api('PATCH', '/seller/store', sellerA, { deliveryFeeSantim: 5000 });
  await api('PATCH', '/seller/store', sellerB, { deliveryFeeSantim: 7000 });
  categoryId = data<{ category: { id: string } }>(
    await api('POST', '/admin/categories', admin, { name: 'Food' }),
  ).category.id;
});
after(() => harness.close());

async function newProduct(token: string, overrides: Record<string, unknown> = {}) {
  const created = await api('POST', '/seller/products', token, {
    categoryId,
    name: 'Order Item',
    description: 'Fake product for tests',
    priceSantim: 45000,
    stockQuantity: 5,
    ...overrides,
  });
  assert.equal(created.status, 201);
  const { id } = data<{ product: { id: string } }>(created).product;
  await api('PATCH', `/seller/products/${id}`, token, { status: 'active' });
  return id;
}

async function customer(key: string, city = 'Addis Ababa') {
  const token = await signUp(`${key}@example.test`);
  const result = await api('POST', '/addresses', token, {
    recipientName: 'Test User',
    phone: '+251900000000',
    city,
    landmark: 'Near the test school',
  });
  assert.equal(result.status, 201);
  const addressId = data<{ address: { id: string } }>(result).address.id;
  return { token, addressId };
}

const add = (token: string, productId: string, quantity: number) =>
  api('POST', '/cart/items', token, { productId, quantity });

const cartTotal = (result: { body: { data?: unknown } }) =>
  data<{ cart: { totals: { totalSantim: number } } }>(result).cart.totals.totalSantim;

// Sends the total the customer saw, like a real client.
const checkout = async (
  token: string,
  addressId: string,
  extra: Record<string, unknown> = {},
) =>
  api('POST', '/orders', token, {
    addressId,
    idempotencyKey: randomUUID(),
    expectedTotalSantim: cartTotal(await api('GET', '/cart', token)),
    ...extra,
  });

const stockOf = async (productId: string) => {
  const { rows } = await harness.pool.query('SELECT stock_quantity FROM products WHERE id = $1', [
    productId,
  ]);
  return rows[0].stock_quantity as number;
};

test('checkout splits one order by seller, with snapshots, totals and history', async () => {
  const { token, addressId } = await customer('buyer-split');
  const fromA = await newProduct(sellerA, { name: 'Original Name', priceSantim: 45000 });
  const fromB = await newProduct(sellerB, { priceSantim: 20000, stockQuantity: 3 });
  await add(token, fromA, 2);
  await add(token, fromB, 1);

  const result = await checkout(token, addressId, { expectedTotalSantim: 122000 });
  assert.equal(result.status, 201);
  const order = data<{ order: Order }>(result).order;

  assert.match(order.orderNumber, /^AF-\d{8}-[A-Z2-9]{6}$/);
  assert.equal(order.paymentMethod, 'cod');
  assert.equal(order.itemsTotalSantim, 110000);
  assert.equal(order.deliveryTotalSantim, 12000);
  assert.equal(order.totalSantim, 122000);
  assert.equal(order.sellerOrders.length, 2);
  for (const part of order.sellerOrders) {
    assert.equal(part.status, 'pending');
    assert.equal(part.history.length, 1);
  }

  assert.equal(await stockOf(fromA), 3);
  assert.equal(await stockOf(fromB), 2);
  const cart = data<{ cart: { sellers: unknown[] } }>(await api('GET', '/cart', token)).cart;
  assert.equal(cart.sellers.length, 0);

  // Later edits by the seller do not change a past order.
  await api('PATCH', `/seller/products/${fromA}`, sellerA, { name: 'Renamed', priceSantim: 99999 });
  const again = data<{ order: Order }>(await api('GET', `/orders/${order.id}`, token)).order;
  const item = again.sellerOrders.flatMap((part) => part.items).find((entry) => entry.quantity === 2);
  assert.equal(item?.productName, 'Original Name');
  assert.equal(item?.unitPriceSantim, 45000);
  assert.equal(again.totalSantim, 122000);
});

test('a repeated request returns the same order and takes stock only once', async () => {
  const { token, addressId } = await customer('buyer-repeat');
  const productId = await newProduct(sellerA);
  await add(token, productId, 1);
  const key = randomUUID();
  const expectedTotalSantim = cartTotal(await api('GET', '/cart', token));
  const send = (id: string) =>
    api('POST', '/orders', token, { addressId: id, idempotencyKey: key, expectedTotalSantim });

  const first = await send(addressId);
  assert.equal(first.status, 201);
  const second = await send(addressId);
  assert.equal(second.status, 200);
  assert.equal(
    data<{ order: Order }>(second).order.id,
    data<{ order: Order }>(first).order.id,
  );
  assert.equal(await stockOf(productId), 4);

  const other = await api('POST', '/addresses', token, {
    recipientName: 'Test User',
    phone: '+251900000000',
    city: 'Addis Ababa',
    landmark: 'Another place',
  });
  const otherId = data<{ address: { id: string } }>(other).address.id;
  const reused = await send(otherId);
  assert.equal(reused.status, 409);
  assert.equal(reused.body.error.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('unsafe or invalid checkouts are refused and change nothing', async () => {
  const { token, addressId } = await customer('buyer-refused');
  const productId = await newProduct(sellerA);

  const empty = await checkout(token, addressId);
  assert.equal(empty.status, 422);
  assert.equal(empty.body.error.code, 'EMPTY_CART');

  await add(token, productId, 1);

  for (const extra of [{ paymentMethod: 'card' }, { totalSantim: 1 }, { status: 'delivered' }]) {
    assert.equal((await checkout(token, addressId, extra)).status, 422);
  }

  const stale = await checkout(token, addressId, { expectedTotalSantim: 1 });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, 'PRICE_CHANGED');

  const stranger = await customer('buyer-stranger');
  assert.equal((await checkout(token, stranger.addressId)).status, 422);

  const outside = await customer('buyer-outside', 'Adama');
  await add(outside.token, productId, 1);
  const refused = await checkout(outside.token, outside.addressId);
  assert.equal(refused.status, 422);
  assert.equal(refused.body.error.code, 'CITY_NOT_SERVED');

  assert.equal(
    (await api('POST', '/orders', undefined, { addressId, idempotencyKey: randomUUID() })).status,
    401,
  );

  assert.equal(await stockOf(productId), 5);
  const cart = data<{ cart: { sellers: unknown[] } }>(await api('GET', '/cart', token)).cart;
  assert.equal(cart.sellers.length, 1);
});

test('items that became unavailable or short block checkout, and nothing changes', async () => {
  const { token, addressId } = await customer('buyer-changed');
  const productId = await newProduct(sellerA);
  await add(token, productId, 3);
  await api('PATCH', `/seller/products/${productId}`, sellerA, { stockQuantity: 1 });

  const result = await checkout(token, addressId);

  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'CART_CHANGED');
  assert.equal(await stockOf(productId), 1);
  const orders = data<{ orders: unknown[] }>(await api('GET', '/orders', token)).orders;
  assert.equal(orders.length, 0);
});

test('simultaneous buyers can never take more stock than exists', async () => {
  const productId = await newProduct(sellerA, { stockQuantity: 3 });
  const buyers = [];
  for (let index = 0; index < 5; index += 1) {
    const buyer = await customer(`buyer-race-${index}`);
    await add(buyer.token, productId, 1);
    buyers.push(buyer);
  }

  const results = await Promise.all(buyers.map((buyer) => checkout(buyer.token, buyer.addressId)));

  assert.deepEqual(results.map((result) => result.status).sort(), [201, 201, 201, 409, 409]);
  assert.equal(await stockOf(productId), 0);
  const { rows } = await harness.pool.query(
    'SELECT coalesce(sum(quantity), 0)::int AS sold FROM order_items WHERE product_id = $1',
    [productId],
  );
  assert.equal(rows[0].sold, 3);
});

test('customers see only their own orders', async () => {
  const owner = await customer('buyer-owner');
  const other = await customer('buyer-other');
  const productId = await newProduct(sellerA);
  await add(owner.token, productId, 1);
  const order = data<{ order: Order }>(await checkout(owner.token, owner.addressId)).order;

  assert.equal((await api('GET', `/orders/${order.id}`, other.token)).status, 404);
  assert.equal(data<{ orders: unknown[] }>(await api('GET', '/orders', other.token)).orders.length, 0);

  const mine = data<{ orders: { id: string; sellerOrders: unknown[] }[] }>(
    await api('GET', '/orders', owner.token),
  ).orders;
  assert.equal(mine.length, 1);
  assert.equal(mine[0]?.sellerOrders.length, 1);
});

test('checkout needs the total the customer saw', async () => {
  const { token, addressId } = await customer('buyer-total');
  const productId = await newProduct(sellerA);
  await add(token, productId, 1);

  const missing = await api('POST', '/orders', token, { addressId, idempotencyKey: randomUUID() });
  assert.equal(missing.status, 422);
  assert.equal(await stockOf(productId), 5);
});
