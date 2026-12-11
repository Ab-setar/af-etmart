import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApiClient, data } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

type Detail = {
  id: string;
  status: string;
  statusReason: string | null;
  deliveredAt: string | null;
  cashCollectedAt: string | null;
  delivery: { recipientName: string };
  items: { quantity: number }[];
  history: { toStatus: string }[];
};
type Placed = {
  orderNumber: string;
  id: string;
  sellerOrders: { status: string; store: { storeName: string } }[];
};

let harness: Awaited<ReturnType<typeof createAuthHarness>>;
const { api, signUp, makeAdmin, makeSeller } = createApiClient(() => harness);
let admin: string;
let sellerA: string;
let sellerB: string;
let categoryId: string;
let counter = 0;

before(async () => {
  harness = await createAuthHarness();
  admin = await makeAdmin();
  sellerA = await makeSeller(admin, 'ful-a');
  sellerB = await makeSeller(admin, 'ful-b');
  categoryId = data<{ category: { id: string } }>(
    await api('POST', '/admin/categories', admin, { name: 'Goods' }),
  ).category.id;
});
after(() => harness.close());

async function newProduct(token: string) {
  const created = await api('POST', '/seller/products', token, {
    categoryId,
    name: 'Fulfil Item',
    description: 'Fake product for tests',
    priceSantim: 30000,
    stockQuantity: 5,
  });
  const { id } = data<{ product: { id: string } }>(created).product;
  await api('PATCH', `/seller/products/${id}`, token, { status: 'active' });
  return id;
}

async function customer() {
  counter += 1;
  const token = await signUp(`ful-buyer-${counter}@example.test`);
  const result = await api('POST', '/addresses', token, {
    recipientName: 'Test User',
    phone: '+251900000000',
    city: 'Addis Ababa',
    landmark: 'Near the test school',
  });
  return { token, addressId: data<{ address: { id: string } }>(result).address.id };
}

// Places one order with one unit of each product.
async function place(productIds: string[]) {
  const buyer = await customer();
  for (const productId of productIds) {
    await api('POST', '/cart/items', buyer.token, { productId, quantity: 1 });
  }
  const cart = data<{ cart: { totals: { totalSantim: number } } }>(
    await api('GET', '/cart', buyer.token),
  ).cart;
  const result = await api('POST', '/orders', buyer.token, {
    addressId: buyer.addressId,
    idempotencyKey: randomUUID(),
    expectedTotalSantim: cart.totals.totalSantim,
  });
  assert.equal(result.status, 201);
  return { buyer, order: data<{ order: Placed }>(result).order };
}

async function partOf(token: string, orderNumber: string) {
  const list = data<{ orders: { id: string; orderNumber: string }[] }>(
    await api('GET', '/seller/orders?limit=50', token),
  ).orders;
  const found = list.find((entry) => entry.orderNumber === orderNumber);
  assert.ok(found);
  return found.id;
}

const setStatus = (token: string, id: string, status: string, reason?: string) =>
  api('PATCH', `/seller/orders/${id}/status`, token, reason ? { status, reason } : { status });

const stockOf = async (productId: string) => {
  const { rows } = await harness.pool.query('SELECT stock_quantity FROM products WHERE id = $1', [
    productId,
  ]);
  return rows[0].stock_quantity as number;
};

test('sellers see and change only the orders of their own store', async () => {
  const a = await newProduct(sellerA);
  const b = await newProduct(sellerB);
  const { buyer, order } = await place([a, b]);
  const partA = await partOf(sellerA, order.orderNumber);
  const partB = await partOf(sellerB, order.orderNumber);
  assert.notEqual(partA, partB);

  const detail = data<{ order: Detail }>(await api('GET', `/seller/orders/${partA}`, sellerA)).order;
  assert.equal(detail.delivery.recipientName, 'Test User');
  assert.equal(detail.items.length, 1);

  assert.equal((await api('GET', `/seller/orders/${partA}`, sellerB)).status, 404);
  assert.equal((await setStatus(sellerB, partA, 'confirmed')).status, 404);
  assert.equal((await api('GET', '/seller/orders', buyer.token)).status, 403);
  assert.equal((await api('GET', '/seller/orders')).status, 401);

  const delivered = data<{ orders: { orderNumber: string }[] }>(
    await api('GET', '/seller/orders?status=delivered', sellerA),
  ).orders;
  assert.equal(delivered.some((entry) => entry.orderNumber === order.orderNumber), false);
});

test('an order moves through confirm, dispatch and delivery, and invalid jumps are refused', async () => {
  const a = await newProduct(sellerA);
  const { buyer, order } = await place([a]);
  const id = await partOf(sellerA, order.orderNumber);

  assert.equal((await setStatus(sellerA, id, 'dispatched')).status, 409);
  assert.equal((await setStatus(sellerA, id, 'delivered')).status, 409);
  assert.equal((await setStatus(sellerA, id, 'confirmed')).status, 200);
  assert.equal((await setStatus(sellerA, id, 'dispatched')).status, 200);
  const done = await setStatus(sellerA, id, 'delivered');
  assert.equal(done.status, 200);

  const detail = data<{ order: Detail }>(done).order;
  assert.equal(detail.status, 'delivered');
  assert.ok(detail.deliveredAt);
  assert.ok(detail.cashCollectedAt);
  assert.deepEqual(
    detail.history.map((entry) => entry.toStatus),
    ['pending', 'confirmed', 'dispatched', 'delivered'],
  );

  assert.equal((await setStatus(sellerA, id, 'cancelled', 'Too late')).status, 409);
  assert.equal(await stockOf(a), 4);

  const seen = data<{ order: Placed }>(await api('GET', `/orders/${order.id}`, buyer.token)).order;
  assert.equal(seen.sellerOrders[0]?.status, 'delivered');
});

test('rejecting needs a reason and returns stock exactly once', async () => {
  const a = await newProduct(sellerA);
  const b = await newProduct(sellerB);
  const { order } = await place([a, b]);
  const partA = await partOf(sellerA, order.orderNumber);
  const partB = await partOf(sellerB, order.orderNumber);

  assert.equal((await setStatus(sellerA, partA, 'rejected')).status, 422);
  assert.equal(await stockOf(a), 4);

  const rejected = await setStatus(sellerA, partA, 'rejected', 'Out of stock');
  assert.equal(rejected.status, 200);
  assert.equal(data<{ order: Detail }>(rejected).order.statusReason, 'Out of stock');
  assert.equal(await stockOf(a), 5);

  const again = await setStatus(sellerA, partA, 'rejected', 'Out of stock');
  assert.equal(again.status, 409);
  assert.equal(await stockOf(a), 5);

  // The other seller's part is untouched.
  const other = data<{ order: Detail }>(await api('GET', `/seller/orders/${partB}`, sellerB)).order;
  assert.equal(other.status, 'pending');
  assert.equal(await stockOf(b), 4);

  // Two simultaneous rejections: one wins, stock returns once.
  const c = await newProduct(sellerA);
  const second = await place([c]);
  const partC = await partOf(sellerA, second.order.orderNumber);
  const results = await Promise.all([
    setStatus(sellerA, partC, 'rejected', 'Duplicate click'),
    setStatus(sellerA, partC, 'rejected', 'Duplicate click'),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(await stockOf(c), 5);
});

test('customers cancel only what is not yet confirmed', async () => {
  const a = await newProduct(sellerA);
  const b = await newProduct(sellerB);
  const { buyer, order } = await place([a, b]);
  const partA = await partOf(sellerA, order.orderNumber);
  await setStatus(sellerA, partA, 'confirmed');

  const stranger = await customer();
  assert.equal((await api('POST', `/orders/${order.id}/cancel`, stranger.token, {})).status, 404);

  const cancelled = await api('POST', `/orders/${order.id}/cancel`, buyer.token, {});
  assert.equal(cancelled.status, 200);
  const statuses = data<{ order: Placed }>(cancelled).order.sellerOrders.map((part) => part.status);
  assert.deepEqual(statuses.sort(), ['cancelled', 'confirmed']);
  assert.equal(await stockOf(b), 5);
  assert.equal(await stockOf(a), 4);

  const repeat = await api('POST', `/orders/${order.id}/cancel`, buyer.token, {});
  assert.equal(repeat.status, 409);
  assert.equal(repeat.body.error.code, 'NOT_CANCELLABLE');
});

test('admins can cancel a dispatched order, with a reason and an audit log', async () => {
  const a = await newProduct(sellerA);
  const { order } = await place([a]);
  const id = await partOf(sellerA, order.orderNumber);
  await setStatus(sellerA, id, 'confirmed');
  await setStatus(sellerA, id, 'dispatched');

  assert.equal((await api('POST', `/admin/orders/${id}/cancel`, sellerA, { reason: 'x' })).status, 403);
  assert.equal((await api('POST', `/admin/orders/${id}/cancel`, admin, {})).status, 422);

  const result = await api('POST', `/admin/orders/${id}/cancel`, admin, { reason: 'Courier lost it' });
  assert.equal(result.status, 200);
  assert.equal(data<{ order: Detail }>(result).order.status, 'cancelled');
  assert.equal(await stockOf(a), 5);

  const { rows } = await harness.pool.query(
    `SELECT count(*)::int AS total FROM audit_logs
     WHERE action = 'seller_order.cancel' AND target_id = $1`,
    [id],
  );
  assert.equal(rows[0].total, 1);

  assert.equal((await api('POST', `/admin/orders/${id}/cancel`, admin, { reason: 'Again' })).status, 409);
  const list = data<{ orders: { id: string }[] }>(await api('GET', '/admin/orders?limit=50', admin)).orders;
  assert.ok(list.some((entry) => entry.id === id));
  assert.equal((await api('GET', '/admin/orders', sellerA)).status, 403);
});

test('admins suspend and reactivate users, and cannot suspend themselves', async () => {
  const buyer = await customer();
  const { rows } = await harness.pool.query(
    `SELECT id FROM users WHERE email LIKE 'ful-buyer-%' ORDER BY id DESC LIMIT 1`,
  );
  const userId = rows[0].id as string;
  const adminRow = await harness.pool.query(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`);
  const adminId = adminRow.rows[0].id as string;

  assert.equal((await api('POST', `/admin/users/${userId}/suspend`, buyer.token, { reason: 'x' })).status, 403);
  assert.equal((await api('POST', `/admin/users/${userId}/suspend`, admin, {})).status, 422);
  assert.equal(
    (await api('POST', `/admin/users/${adminId}/suspend`, admin, { reason: 'Oops' })).status,
    409,
  );

  const suspended = await api('POST', `/admin/users/${userId}/suspend`, admin, { reason: 'Fraud' });
  assert.equal(suspended.status, 200);
  const state = await harness.pool.query(
    `SELECT u.status, (SELECT count(*)::int FROM refresh_tokens t
       WHERE t.user_id = u.id AND t.revoked_at IS NULL) AS open_tokens
     FROM users u WHERE u.id = $1`,
    [userId],
  );
  assert.equal(state.rows[0].status, 'suspended');
  assert.equal(state.rows[0].open_tokens, 0);
  assert.equal((await api('POST', `/admin/users/${userId}/suspend`, admin, { reason: 'Again' })).status, 409);

  const listed = data<{ users: { id: string }[] }>(
    await api('GET', '/admin/users?status=suspended', admin),
  ).users;
  assert.ok(listed.some((user) => user.id === userId));

  assert.equal((await api('POST', `/admin/users/${userId}/reactivate`, admin)).status, 200);
  const after = await harness.pool.query('SELECT status FROM users WHERE id = $1', [userId]);
  assert.equal(after.rows[0].status, 'active');
});
