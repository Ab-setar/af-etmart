import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApiClient, data } from './apiClient.ts';
import { createAuthHarness } from './authHarness.ts';

type Store = {
  id: string;
  slug: string;
  storeName: string;
  description: string | null;
  deliveryFeeSantim: number;
};

let harness: Awaited<ReturnType<typeof createAuthHarness>>;
const { api, signUp, makeAdmin, makeSeller } = createApiClient(() => harness);
let admin: string;

before(async () => {
  harness = await createAuthHarness();
  admin = await makeAdmin();
});
after(() => harness.close());

const ownStore = async (token: string) =>
  data<{ store: Store }>(await api('GET', '/seller/store', token)).store;

test('a seller edits only their own store', async () => {
  const a = await makeSeller(admin, 'owner-a');
  const b = await makeSeller(admin, 'owner-b');

  const edit = await api('PATCH', '/seller/store', a, {
    description: 'Fresh coffee',
    deliveryFeeSantim: 5000,
  });
  assert.equal(edit.status, 200);
  const edited = data<{ store: Store }>(edit).store;
  assert.equal(edited.description, 'Fresh coffee');
  assert.equal(edited.deliveryFeeSantim, 5000);

  assert.equal((await ownStore(b)).description, null);

  // Fields a seller must not change.
  for (const field of [{ slug: 'x' }, { status: 'suspended' }, { userId: '1' }, { tinNumber: 'X' }]) {
    assert.equal((await api('PATCH', '/seller/store', a, field)).status, 422);
  }

  assert.equal((await api('PATCH', '/seller/store', a, { description: null })).status, 200);

  const customer = await signUp('shopper@example.test');
  assert.equal((await api('GET', '/seller/store', customer)).status, 403);
});

test('delivery fees must be whole, non-negative santim', async () => {
  const token = await makeSeller(admin, 'fees');

  for (const deliveryFeeSantim of [-1, 10.5, 10_000_000_001]) {
    assert.equal((await api('PATCH', '/seller/store', token, { deliveryFeeSantim })).status, 422);
  }
});

test('store names stay unique, whatever the letter case', async () => {
  const a = await makeSeller(admin, 'name-a', 'Name A Shop');
  await makeSeller(admin, 'name-b', 'Name B Shop');

  const result = await api('PATCH', '/seller/store', a, { storeName: 'NAME B SHOP' });

  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'STORE_NAME_TAKEN');
});

test('public store pages hide private business details', async () => {
  const token = await makeSeller(admin, 'public-store', 'Public Shop');
  const { slug } = await ownStore(token);

  const page = await api('GET', `/stores/${slug}`);
  assert.equal(page.status, 200);
  assert.doesNotMatch(JSON.stringify(page.body), /TEST-TIN|TEST-LICENSE|Test Owner/);

  const list = await api('GET', '/stores');
  const slugs = data<{ stores: Store[] }>(list).stores.map((store) => store.slug);
  assert.ok(slugs.includes(slug));

  assert.equal((await api('GET', '/stores/no-such-store')).status, 404);
});

test('a suspended store disappears, cannot be edited and can be reactivated', async () => {
  const token = await makeSeller(admin, 'suspend-me');
  const { id, slug } = await ownStore(token);

  assert.equal((await api('POST', `/admin/stores/${id}/suspend`, token, { reason: 'x' })).status, 403);
  assert.equal((await api('POST', `/admin/stores/${id}/suspend`, admin, {})).status, 422);

  const suspended = await api('POST', `/admin/stores/${id}/suspend`, admin, { reason: 'Complaints' });
  assert.equal(suspended.status, 200);
  assert.equal((await api('POST', `/admin/stores/${id}/suspend`, admin, { reason: 'Again' })).status, 409);

  assert.equal((await api('GET', `/stores/${slug}`)).status, 404);
  const list = data<{ stores: Store[] }>(await api('GET', '/stores?limit=100')).stores;
  assert.ok(!list.some((store) => store.slug === slug));
  assert.equal((await api('PATCH', '/seller/store', token, { description: 'Hi' })).status, 403);

  assert.equal((await api('POST', `/admin/stores/${id}/reactivate`, admin, {})).status, 200);
  assert.equal((await api('GET', `/stores/${slug}`)).status, 200);

  const { rows } = await harness.pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE target_id = $1 AND action LIKE 'store.%'",
    [id],
  );
  assert.equal(rows[0].n, 2);
});

test('admins can list stores by status', async () => {
  const result = await api('GET', '/admin/stores?status=active&limit=5', admin);

  assert.equal(result.status, 200);
  assert.equal((await api('GET', '/admin/stores', await signUp('plain@example.test'))).status, 403);
});

test('admins manage categories, and the public sees only active ones', async () => {
  const customer = await signUp('category-customer@example.test');
  assert.equal((await api('POST', '/admin/categories', customer, { name: 'X' })).status, 403);

  const created = await api('POST', '/admin/categories', admin, { name: 'Electronics' });
  assert.equal(created.status, 201);
  const category = data<{ category: { id: string; slug: string } }>(created).category;
  assert.equal(category.slug, 'electronics');

  const duplicate = await api('POST', '/admin/categories', admin, { name: 'ELECTRONICS' });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'CATEGORY_EXISTS');

  // Names without Latin letters need an explicit slug.
  assert.equal((await api('POST', '/admin/categories', admin, { name: 'ቡና' })).status, 422);
  assert.equal((await api('POST', '/admin/categories', admin, { name: 'ቡና', slug: 'coffee' })).status, 201);

  const names = async (path: string, token?: string) =>
    data<{ categories: { slug: string }[] }>(await api('GET', path, token)).categories.map(
      (item) => item.slug,
    );
  assert.ok((await names('/categories')).includes('electronics'));

  const hide = await api('PATCH', `/admin/categories/${category.id}`, admin, { isActive: false });
  assert.equal(hide.status, 200);
  assert.ok(!(await names('/categories')).includes('electronics'));
  assert.ok((await names('/admin/categories', admin)).includes('electronics'));

  assert.equal((await api('PATCH', `/admin/categories/${category.id}`, admin, { slug: 'new' })).status, 422);
  assert.equal((await api('PATCH', '/admin/categories/999999', admin, { name: 'Y' })).status, 404);

  const { rows } = await harness.pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE target_type = 'category'",
  );
  assert.equal(rows[0].n, 3);
});
