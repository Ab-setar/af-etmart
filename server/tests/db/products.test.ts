import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApiClient, data } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

type Image = { id: string; storageKey: string };
type Product = {
  id: string;
  name: string;
  status: string;
  priceSantim: number;
  images: Image[];
};

let harness: Awaited<ReturnType<typeof createAuthHarness>>;
const { api, signUp, makeAdmin, makeSeller } = createApiClient(() => harness);
let admin: string;
let sellerA: string;
let sellerB: string;
let food: string;
let gadgets: string;

const newCategory = async (name: string) =>
  data<{ category: { id: string } }>(await api('POST', '/admin/categories', admin, { name }))
    .category.id;

before(async () => {
  harness = await createAuthHarness();
  admin = await makeAdmin();
  sellerA = await makeSeller(admin, 'products-a');
  sellerB = await makeSeller(admin, 'products-b');
  food = await newCategory('Food');
  gadgets = await newCategory('Gadgets');
});
after(() => harness.close());

const body = (overrides: Record<string, unknown> = {}) => ({
  categoryId: food,
  name: 'Test Coffee',
  description: 'Fake product for tests',
  priceSantim: 45000,
  stockQuantity: 10,
  ...overrides,
});

async function create(token: string, overrides: Record<string, unknown> = {}) {
  const result = await api('POST', '/seller/products', token, body(overrides));
  assert.equal(result.status, 201);
  return data<{ product: Product }>(result).product;
}

const publish = (token: string, id: string) =>
  api('PATCH', `/seller/products/${id}`, token, { status: 'active' });

const names = async (query: string) =>
  data<{ products: Product[] }>(await api('GET', `/products?${query}`)).products.map(
    (product) => product.name,
  );

test('a seller creates and edits only their own products', async () => {
  const product = await create(sellerA);
  assert.equal(product.status, 'draft');

  // Another seller cannot see or change it, and gets the same answer as for a missing product.
  assert.equal((await api('GET', `/seller/products/${product.id}`, sellerB)).status, 404);
  assert.equal(
    (await api('PATCH', `/seller/products/${product.id}`, sellerB, { priceSantim: 1 })).status,
    404,
  );

  const edit = await api('PATCH', `/seller/products/${product.id}`, sellerA, { priceSantim: 50000 });
  assert.equal(data<{ product: Product }>(edit).product.priceSantim, 50000);

  const own = async (token: string) =>
    data<{ products: Product[] }>(await api('GET', '/seller/products', token)).products;
  assert.ok((await own(sellerA)).some((item) => item.id === product.id));
  assert.ok(!(await own(sellerB)).some((item) => item.id === product.id));

  const customer = await signUp('products-customer@example.test');
  assert.equal((await api('POST', '/seller/products', customer, body())).status, 403);
});

test('product input is validated', async () => {
  const invalid = [
    { priceSantim: 0 },
    { priceSantim: 1.5 },
    { stockQuantity: -1 },
    { status: 'suspended' },
    { sellerId: '1' },
    { categoryId: '999999' },
  ];

  for (const overrides of invalid) {
    assert.equal((await api('POST', '/seller/products', sellerA, body(overrides))).status, 422);
  }
});

test('products cannot be placed in an inactive category', async () => {
  const hidden = await newCategory('Hidden');
  await api('PATCH', `/admin/categories/${hidden}`, admin, { isActive: false });

  assert.equal((await api('POST', '/seller/products', sellerA, body({ categoryId: hidden }))).status, 422);
});

test('drafts are hidden until published, and public pages show no private fields', async () => {
  const product = await create(sellerA, { name: 'Draft Item' });
  assert.equal((await api('GET', `/products/${product.id}`)).status, 404);

  assert.equal((await publish(sellerA, product.id)).status, 200);
  const page = await api('GET', `/products/${product.id}`);

  assert.equal(page.status, 200);
  assert.equal(data<{ product: Product }>(page).product.priceSantim, 45000);
  assert.doesNotMatch(JSON.stringify(page.body), /moderationReason|sellerId|TEST-TIN/);
});

test('search, filters, sorting and paging', async () => {
  const items = [
    { name: 'Zq Coffee Beans', priceSantim: 45000 },
    { name: 'Zq Coffee Mug', priceSantim: 20000 },
    { name: 'Zq Cotton Scarf', priceSantim: 35000, categoryId: gadgets },
  ];
  for (const item of items) await publish(sellerA, (await create(sellerA, item)).id);

  assert.equal((await names('q=zq')).length, 3);
  assert.deepEqual((await names('q=zq%20coffee')).sort(), ['Zq Coffee Beans', 'Zq Coffee Mug']);
  assert.deepEqual((await names('q=zq&minPrice=30000')).sort(), ['Zq Coffee Beans', 'Zq Cotton Scarf']);
  assert.deepEqual(await names('q=zq&sort=price_asc'), ['Zq Coffee Mug', 'Zq Cotton Scarf', 'Zq Coffee Beans']);
  assert.deepEqual(await names(`q=zq&categoryId=${gadgets}`), ['Zq Cotton Scarf']);

  // Search text is not a pattern: "%%" matches nothing.
  assert.deepEqual(await names('q=%25%25'), []);

  const page = await api('GET', '/products?q=zq&limit=1');
  assert.equal((page.body as unknown as { meta: { hasMore: boolean } }).meta.hasMore, true);

  for (const query of ['q=z', 'limit=1000', 'minPrice=10&maxPrice=5', 'sort=random']) {
    assert.equal((await api('GET', `/products?${query}`)).status, 422);
  }
});

test('images can be added, reordered and deleted, up to a limit', async () => {
  const product = await create(sellerA, { name: 'Image Item' });
  const url = `/seller/products/${product.id}/images`;
  const add = (token: string, storageKey: string) => api('POST', url, token, { storageKey });

  const ids: string[] = [];
  for (const key of ['img/a.jpg', 'img/b.jpg', 'img/c.jpg']) {
    const result = await add(sellerA, key);
    assert.equal(result.status, 201);
    ids.push(data<{ image: Image }>(result).image.id);
  }

  assert.equal((await add(sellerA, 'img/a.jpg')).status, 409);
  assert.equal((await add(sellerB, 'img/other.jpg')).status, 404);
  assert.equal((await add(sellerA, '../secret.jpg')).status, 422);

  const [a, b, c] = ids as [string, string, string];
  const reorder = await api('PUT', `${url}/order`, sellerA, { imageIds: [c, a, b] });
  assert.equal(reorder.status, 200);
  assert.deepEqual(
    data<{ images: Image[] }>(reorder).images.map((image) => image.id),
    [c, a, b],
  );
  assert.equal((await api('PUT', `${url}/order`, sellerA, { imageIds: [c, a] })).status, 422);

  assert.equal((await api('DELETE', `${url}/${b}`, sellerB)).status, 404);
  assert.equal((await api('DELETE', `${url}/${b}`, sellerA)).status, 200);

  for (let index = 0; index < 6; index += 1) {
    assert.equal((await add(sellerA, `img/more-${index}.jpg`)).status, 201);
  }
  const overLimit = await add(sellerA, 'img/too-many.jpg');
  assert.equal(overLimit.status, 409);
  assert.equal(overLimit.body.error.code, 'IMAGE_LIMIT');
});

test('admins can suspend a product, and the seller cannot undo it', async () => {
  const product = await create(sellerA, { name: 'Moderated Item' });
  await publish(sellerA, product.id);

  assert.equal((await api('POST', `/admin/products/${product.id}/suspend`, sellerA, { reason: 'x' })).status, 403);
  assert.equal((await api('POST', `/admin/products/${product.id}/suspend`, admin, {})).status, 422);
  assert.equal(
    (await api('POST', `/admin/products/${product.id}/suspend`, admin, { reason: 'Prohibited item' })).status,
    200,
  );

  assert.equal((await api('GET', `/products/${product.id}`)).status, 404);
  const attempt = await api('PATCH', `/seller/products/${product.id}`, sellerA, { status: 'active' });
  assert.equal(attempt.status, 403);

  assert.equal((await api('POST', `/admin/products/${product.id}/reactivate`, admin, {})).status, 200);
  const back = await api('GET', `/seller/products/${product.id}`, sellerA);
  assert.equal(data<{ product: Product }>(back).product.status, 'draft');

  const { rows } = await harness.pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE target_id = $1 AND action LIKE 'product.%'",
    [product.id],
  );
  assert.equal(rows[0].n, 2);
});

test('products of a suspended store are hidden and cannot be created', async () => {
  const token = await makeSeller(admin, 'store-hidden');
  const product = await create(token, { name: 'Store Hidden Item' });
  await publish(token, product.id);

  const store = data<{ store: { id: string } }>(await api('GET', '/seller/store', token)).store;
  await api('POST', `/admin/stores/${store.id}/suspend`, admin, { reason: 'Review' });

  assert.equal((await api('GET', `/products/${product.id}`)).status, 404);
  assert.ok(!(await names('q=store%20hidden')).includes('Store Hidden Item'));
  assert.equal((await api('POST', '/seller/products', token, body())).status, 403);

  await api('POST', `/admin/stores/${store.id}/reactivate`, admin, {});
  assert.equal((await api('GET', `/products/${product.id}`)).status, 200);
});
