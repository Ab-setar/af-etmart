import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApiClient, data } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

type Address = { id: string; isDefault: boolean };
type CartItem = { productId: string; quantity: number; issue: string | null };
type Cart = {
  sellers: { items: CartItem[]; subtotalSantim: number; deliveryFeeSantim: number }[];
  totals: { itemsTotalSantim: number; deliveryTotalSantim: number; totalSantim: number };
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
  sellerA = await makeSeller(admin, 'shop-a');
  sellerB = await makeSeller(admin, 'shop-b');
  await api('PATCH', '/seller/store', sellerA, { deliveryFeeSantim: 5000 });
  await api('PATCH', '/seller/store', sellerB, { deliveryFeeSantim: 7000 });
  categoryId = data<{ category: { id: string } }>(
    await api('POST', '/admin/categories', admin, { name: 'Food' }),
  ).category.id;
});
after(() => harness.close());

// ---- Addresses ----

const addressBody = (overrides: Record<string, unknown> = {}) => ({
  recipientName: 'Test User',
  phone: '+251900000000',
  city: 'Test City',
  landmark: 'Near the test school',
  ...overrides,
});

const addresses = async (token: string) =>
  data<{ addresses: Address[] }>(await api('GET', '/addresses', token)).addresses;

const addAddress = async (token: string, overrides: Record<string, unknown> = {}) => {
  const result = await api('POST', '/addresses', token, addressBody(overrides));
  assert.equal(result.status, 201);
  return data<{ address: Address }>(result).address;
};

test('the first address is the default, and only one address is the default', async () => {
  const token = await signUp('address-default@example.test');
  const first = await addAddress(token);
  const second = await addAddress(token);
  assert.equal(first.isDefault, true);
  assert.equal(second.isDefault, false);

  const move = await api('PATCH', `/addresses/${second.id}`, token, { isDefault: true });
  assert.equal(move.status, 200);

  const list = await addresses(token);
  assert.equal(list.filter((address) => address.isDefault).length, 1);
  assert.equal(list.find((address) => address.isDefault)?.id, second.id);
});

test('addresses are private to their owner', async () => {
  const owner = await signUp('address-owner@example.test');
  const other = await signUp('address-other@example.test');
  const address = await addAddress(owner);

  assert.equal((await addresses(other)).length, 0);
  assert.equal((await api('PATCH', `/addresses/${address.id}`, other, { city: 'X' })).status, 404);
  assert.equal((await api('DELETE', `/addresses/${address.id}`, other)).status, 404);
  assert.equal((await addresses(owner)).length, 1);
});

test('address input is validated', async () => {
  const token = await signUp('address-invalid@example.test');
  const address = await addAddress(token);

  for (const overrides of [{ phone: '0900' }, { landmark: '  ' }, { userId: '1' }]) {
    assert.equal((await api('POST', '/addresses', token, addressBody(overrides))).status, 422);
  }
  assert.equal((await api('PATCH', `/addresses/${address.id}`, token, { isDefault: false })).status, 422);
  assert.equal((await api('PATCH', `/addresses/${address.id}`, token, {})).status, 422);
});

test('deleting the default promotes another address, and there is a limit', async () => {
  const token = await signUp('address-limit@example.test');
  const first = await addAddress(token);
  await addAddress(token);

  assert.equal((await api('DELETE', `/addresses/${first.id}`, token)).status, 200);
  const remaining = await addresses(token);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0]?.isDefault, true);

  for (let index = 0; index < 9; index += 1) await addAddress(token);
  const overLimit = await api('POST', '/addresses', token, addressBody());
  assert.equal(overLimit.status, 409);
  assert.equal(overLimit.body.error.code, 'ADDRESS_LIMIT');
});

// ---- Cart ----

async function newProduct(token: string, overrides: Record<string, unknown> = {}) {
  const created = await api('POST', '/seller/products', token, {
    categoryId,
    name: 'Cart Item',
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

const cartOf = (result: { body: { data?: unknown } }) => data<{ cart: Cart }>(result).cart;
const add = (token: string, productId: string, quantity: number) =>
  api('POST', '/cart/items', token, { productId, quantity });

test('adding to the cart merges quantities and respects stock and limits', async () => {
  const token = await signUp('cart-merge@example.test');
  const productId = await newProduct(sellerA);

  await add(token, productId, 2);
  const merged = cartOf(await add(token, productId, 2));
  assert.equal(merged.sellers[0]?.items[0]?.quantity, 4);

  const tooMany = await add(token, productId, 2);
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.body.error.code, 'INSUFFICIENT_STOCK');

  assert.equal((await add(token, productId, 100)).status, 422);
  assert.equal((await add(token, productId, 0)).status, 422);
});

test('the cart groups items by seller with delivery fees and exact totals', async () => {
  const token = await signUp('cart-totals@example.test');
  const fromA = await newProduct(sellerA, { priceSantim: 45000 });
  const fromB = await newProduct(sellerB, { priceSantim: 20000 });

  await add(token, fromA, 2);
  const cart = cartOf(await add(token, fromB, 1));

  assert.equal(cart.sellers.length, 2);
  assert.deepEqual(cart.totals, {
    itemsTotalSantim: 110000,
    deliveryTotalSantim: 12000,
    totalSantim: 122000,
  });
});

test('unavailable and over-stock items are flagged and left out of the totals', async () => {
  const token = await signUp('cart-issues@example.test');
  const archived = await newProduct(sellerA);
  const lowStock = await newProduct(sellerB, { priceSantim: 20000 });
  await add(token, archived, 1);
  await add(token, lowStock, 3);

  await api('PATCH', `/seller/products/${archived}`, sellerA, { status: 'archived' });
  await api('PATCH', `/seller/products/${lowStock}`, sellerB, { stockQuantity: 1 });

  const cart = cartOf(await api('GET', '/cart', token));
  const issues = cart.sellers.flatMap((seller) => seller.items.map((item) => item.issue)).sort();
  assert.deepEqual(issues, ['insufficient_stock', 'unavailable']);
  assert.deepEqual(cart.totals, { itemsTotalSantim: 0, deliveryTotalSantim: 0, totalSantim: 0 });
});

test('sellers can buy from other stores but not from their own', async () => {
  const own = await newProduct(sellerA);
  const other = await newProduct(sellerB);

  const refused = await add(sellerA, own, 1);
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'OWN_PRODUCT');

  assert.equal((await add(sellerA, other, 1)).status, 200);
});

test('cart quantities can be changed, removed and cleared, and carts are separate', async () => {
  const one = await signUp('cart-one@example.test');
  const two = await signUp('cart-two@example.test');
  const productId = await newProduct(sellerA);
  await add(one, productId, 1);
  await add(two, productId, 1);

  const changed = cartOf(await api('PATCH', `/cart/items/${productId}`, one, { quantity: 3 }));
  assert.equal(changed.sellers[0]?.items[0]?.quantity, 3);
  assert.equal((await api('PATCH', `/cart/items/${productId}`, one, { quantity: 6 })).status, 409);

  assert.equal(cartOf(await api('DELETE', `/cart/items/${productId}`, one)).sellers.length, 0);
  await add(one, productId, 1);
  assert.equal(cartOf(await api('DELETE', '/cart', one)).sellers.length, 0);

  assert.equal(cartOf(await api('GET', '/cart', two)).sellers.length, 1);
});

test('the cart needs a login and only accepts products that are for sale', async () => {
  const token = await signUp('cart-guard@example.test');
  const created = await api('POST', '/seller/products', sellerA, {
    categoryId,
    name: 'Draft Cart Item',
    description: 'Fake product for tests',
    priceSantim: 1000,
    stockQuantity: 1,
  });
  const draft = data<{ product: { id: string } }>(created).product.id;

  assert.equal((await api('GET', '/cart')).status, 401);
  assert.equal((await add(token, draft, 1)).status, 404);
});
