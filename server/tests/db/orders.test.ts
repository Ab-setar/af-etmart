import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Client } from 'pg';
import { insert } from './factories.ts';
import { withMigratedSchema } from './schema.ts';
import { addSeller, setupShop } from './shop.ts';

const addOrder = (client: Client, customerId: string, overrides: Record<string, unknown> = {}) =>
  insert(client, 'orders', {
    order_number: 'TEST-1',
    customer_id: customerId,
    recipient_name: 'Test User',
    phone: '+251900000000',
    city: 'Test City',
    landmark: 'Near the test school',
    items_total_santim: 10000,
    delivery_total_santim: 500,
    total_santim: 10500,
    idempotency_key: randomUUID(),
    request_hash: 'test-hash',
    ...overrides,
  });

const sellerOrder = (orderId: string, sellerId: string) => ({
  order_id: orderId,
  seller_id: sellerId,
  subtotal_santim: 10000,
  delivery_fee_santim: 500,
  total_santim: 10500,
});

const item = (sellerOrderId: string, sellerId: string, productId: string) => ({
  seller_order_id: sellerOrderId,
  seller_id: sellerId,
  product_id: productId,
  product_name: 'Test Coffee',
  unit_price_santim: 5000,
  quantity: 2,
  line_total_santim: 10000,
});

test('order totals and payment method are enforced', async () => {
  await withMigratedSchema(async (client) => {
    const { customer } = await setupShop(client);

    await assert.rejects(addOrder(client, customer.id, { total_santim: 1 }), {
      constraint: 'orders_total_check',
    });
    await assert.rejects(addOrder(client, customer.id, { payment_method: 'card' }), {
      constraint: 'orders_payment_method_check',
    });
  });
});

test('a repeated checkout key cannot create a second order', async () => {
  await withMigratedSchema(async (client) => {
    const { customer } = await setupShop(client);
    const key = randomUUID();
    await addOrder(client, customer.id, { idempotency_key: key });

    await assert.rejects(
      addOrder(client, customer.id, { order_number: 'TEST-2', idempotency_key: key }),
      { constraint: 'orders_idempotency_key' },
    );
  });
});

test('seller order status rules are enforced', async () => {
  await withMigratedSchema(async (client) => {
    const { admin, customer, store } = await setupShop(client);
    const order = await addOrder(client, customer.id);
    const cases: [Record<string, unknown>, string][] = [
      [{ status: 'delivered' }, 'seller_orders_delivered_check'],
      [{ status: 'rejected' }, 'seller_orders_rejected_reason_check'],
      [{ cash_collected_at: new Date(), cash_recorded_by: admin.id }, 'seller_orders_cash_check'],
    ];

    for (const [values, constraint] of cases) {
      const attempt = insert(client, 'seller_orders', {
        ...sellerOrder(order.id, store.id),
        ...values,
      });
      await assert.rejects(attempt, { constraint });
    }

    // Cancelling does not require a reason.
    await insert(client, 'seller_orders', {
      ...sellerOrder(order.id, store.id),
      status: 'cancelled',
    });
  });
});

test("an order item cannot use another seller's product", async () => {
  await withMigratedSchema(async (client) => {
    const { admin, customer, product } = await setupShop(client);
    const other = await addSeller(client, 'second-store', admin.id);
    const order = await addOrder(client, customer.id);
    const part = await insert(client, 'seller_orders', sellerOrder(order.id, other.id));

    await assert.rejects(insert(client, 'order_items', item(part.id, other.id, product.id)), {
      constraint: 'order_items_product_fkey',
    });
  });
});

test('order items and audit logs are permanent', async () => {
  await withMigratedSchema(async (client) => {
    const { admin, customer, store, product } = await setupShop(client);
    const order = await addOrder(client, customer.id);
    const part = await insert(client, 'seller_orders', sellerOrder(order.id, store.id));
    await insert(client, 'order_items', item(part.id, store.id, product.id));
    await insert(client, 'audit_logs', {
      actor_id: admin.id,
      action: 'store.approve',
      target_type: 'store',
      target_id: store.id,
    });

    for (const sql of [
      'UPDATE order_items SET product_name = product_name',
      'DELETE FROM order_items',
      'DELETE FROM audit_logs',
    ]) {
      await assert.rejects(client.query(sql), { code: '23001' });
    }
  });
});
