import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insert } from './factories.ts';
import { withMigratedSchema } from './schema.ts';
import { addProduct, setupShop } from './shop.ts';

test('product values are constrained', async () => {
  await withMigratedSchema(async (client) => {
    const { store, category } = await setupShop(client);
    const cases: [Record<string, unknown>, string][] = [
      [{ price_santim: 0 }, 'products_price_check'],
      [{ stock_quantity: -1 }, 'products_stock_check'],
      [{ status: 'deleted' }, 'products_status_check'],
      [{ status: 'suspended' }, 'products_suspended_reason_check'],
    ];

    for (const [values, constraint] of cases) {
      const attempt = addProduct(client, store.id, category.id, { slug: 'other', ...values });
      await assert.rejects(attempt, { constraint });
    }
  });
});

test('images can swap positions but not share one', async () => {
  await withMigratedSchema(async (client) => {
    const { product } = await setupShop(client);
    const image = (key: string, position: number) =>
      insert(client, 'product_images', {
        product_id: product.id,
        storage_key: key,
        sort_order: position,
      });
    await image('a.jpg', 0);
    await image('b.jpg', 1);

    await client.query('UPDATE product_images SET sort_order = 1 - sort_order');

    await assert.rejects(image('c.jpg', 0), { constraint: 'product_images_position_key' });
  });
});

test('a cart holds each product once, in a valid quantity', async () => {
  await withMigratedSchema(async (client) => {
    const { customer, product } = await setupShop(client);
    const cart = await insert(client, 'carts', { user_id: customer.id });
    const add = (quantity: number) =>
      insert(client, 'cart_items', { cart_id: cart.id, product_id: product.id, quantity });

    await assert.rejects(add(100), { constraint: 'cart_items_quantity_check' });
    await add(1);
    await assert.rejects(add(1), { constraint: 'cart_items_cart_product_key' });
  });
});
