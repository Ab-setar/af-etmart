import { createHash } from 'node:crypto';
import { isServedCity } from '../../config/delivery.ts';
import { withTransaction, type Run } from '../../db/transaction.ts';
import { AppError, conflictError, notFoundError, validationError } from '../../lib/errors.ts';
import { newOrderNumber } from '../../lib/orderNumber.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { CheckoutInput, ListQuery } from './schemas.ts';

type LineRow = {
  product_id: string;
  quantity: number;
  name: string;
  price_santim: string;
  stock_quantity: number;
  seller_id: string;
  status: string;
  store_status: string;
  owner_id: string;
  delivery_fee_santim: string;
  category_active: boolean;
};

type Problem = { productId: string; problem: 'unavailable' | 'insufficient_stock'; available?: number };

type Group = { sellerId: string; deliveryFee: number; lines: LineRow[] };

const ALREADY_OPEN = 'IDEMPOTENCY_KEY_REUSED';
const MAX_PENDING_ORDERS = 5;

// Everything below uses whole santim. The largest possible total
// (10,000,000,000 x 99 x 50 items) is far below the safe JavaScript integer limit,
// and the database re-checks every sum with its own constraints.
export async function checkout(deps: AuthDependencies, userId: string, input: CheckoutInput) {
  const requestHash = createHash('sha256').update(input.addressId).digest('hex');

  return withTransaction(deps.db, async (run) => {
    // Locking the cart makes two requests from the same person take turns.
    const cart = await run<{ id: string }>('SELECT id FROM carts WHERE user_id = $1 FOR UPDATE', [
      userId,
    ]);
    const cartId = cart.rows[0]?.id;

    // A repeated request returns the order it already created.
    const existing = await run<{ id: string; request_hash: string }>(
      'SELECT id, request_hash FROM orders WHERE customer_id = $1 AND idempotency_key = $2',
      [userId, input.idempotencyKey],
    );
    const previous = existing.rows[0];
    if (previous) {
      if (previous.request_hash !== requestHash) {
        throw conflictError('This key was already used for a different request', ALREADY_OPEN);
      }
      return { order: await loadOrder(run, userId, previous.id), created: false };
    }

    if (!cartId) throw new AppError(422, 'EMPTY_CART', 'Your cart is empty');

    // The cart lock above makes this count safe against two simultaneous checkouts.
    const open = await run<{ n: number }>(
      `SELECT count(DISTINCT so.order_id)::int AS n
       FROM seller_orders so JOIN orders o ON o.id = so.order_id
       WHERE o.customer_id = $1 AND so.status = 'pending'`,
      [userId],
    );
    if ((open.rows[0]?.n ?? 0) >= MAX_PENDING_ORDERS) {
      throw conflictError(
        'You have too many orders waiting for confirmation. Wait for the sellers or cancel one.',
        'TOO_MANY_PENDING_ORDERS',
      );
    }

    const address = await run<{
      recipient_name: string;
      phone: string;
      city: string;
      subcity: string | null;
      woreda: string | null;
      house_number: string | null;
      landmark: string;
    }>(
      `SELECT recipient_name, phone, city, subcity, woreda, house_number, landmark
       FROM addresses WHERE id = $1 AND user_id = $2`,
      [input.addressId, userId],
    );
    const destination = address.rows[0];
    if (!destination) {
      throw validationError([{ field: 'body.addressId', message: 'Address not found' }]);
    }
    if (!isServedCity(destination.city)) {
      throw new AppError(422, 'CITY_NOT_SERVED', 'We currently deliver only in Addis Ababa');
    }

    // Products are locked in ID order, so two checkouts cannot deadlock.
    const { rows: lines } = await run<LineRow>(
      `SELECT ci.product_id, ci.quantity, p.name, p.price_santim, p.stock_quantity, p.seller_id,
         p.status, s.status AS store_status, s.user_id AS owner_id, s.delivery_fee_santim,
         c.is_active AS category_active
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN seller_profiles s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       WHERE ci.cart_id = $1
       ORDER BY p.id
       FOR UPDATE OF p`,
      [cartId],
    );
    if (lines.length === 0) throw new AppError(422, 'EMPTY_CART', 'Your cart is empty');

    const problems: Problem[] = [];
    for (const line of lines) {
      if (line.owner_id === userId) {
        throw new AppError(403, 'OWN_PRODUCT', 'You cannot buy your own products');
      }
      if (line.status !== 'active' || line.store_status !== 'active' || !line.category_active) {
        problems.push({ productId: line.product_id, problem: 'unavailable' });
      } else if (line.quantity > line.stock_quantity) {
        problems.push({
          productId: line.product_id,
          problem: 'insufficient_stock',
          available: line.stock_quantity,
        });
      }
    }
    if (problems.length > 0) {
      throw conflictError('Some items in your cart cannot be ordered', 'CART_CHANGED', problems);
    }

    const groups = new Map<string, Group>();
    for (const line of lines) {
      const group = groups.get(line.seller_id) ?? {
        sellerId: line.seller_id,
        deliveryFee: Number(line.delivery_fee_santim),
        lines: [],
      };
      group.lines.push(line);
      groups.set(line.seller_id, group);
    }

    const subtotalOf = (group: Group) =>
      group.lines.reduce((sum, line) => sum + Number(line.price_santim) * line.quantity, 0);
    const itemsTotal = [...groups.values()].reduce((sum, group) => sum + subtotalOf(group), 0);
    const deliveryTotal = [...groups.values()].reduce((sum, group) => sum + group.deliveryFee, 0);
    const total = itemsTotal + deliveryTotal;

    if (input.expectedTotalSantim !== total) {
      throw conflictError(
        'Prices or delivery fees changed. Review your cart and try again.',
        'PRICE_CHANGED',
        { totalSantim: total },
      );
    }

    const created = await run<{ id: string }>(
      `INSERT INTO orders (order_number, customer_id, recipient_name, phone, city, subcity,
         woreda, house_number, landmark, items_total_santim, delivery_total_santim,
         total_santim, idempotency_key, request_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [
        newOrderNumber(),
        userId,
        destination.recipient_name,
        destination.phone,
        destination.city,
        destination.subcity,
        destination.woreda,
        destination.house_number,
        destination.landmark,
        itemsTotal,
        deliveryTotal,
        total,
        input.idempotencyKey,
        requestHash,
      ],
    );
    const orderId = created.rows[0]?.id;
    if (!orderId) throw new Error('Order insert returned no row');

    for (const group of groups.values()) {
      const subtotal = subtotalOf(group);
      const part = await run<{ id: string }>(
        `INSERT INTO seller_orders (order_id, seller_id, subtotal_santim, delivery_fee_santim, total_santim)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [orderId, group.sellerId, subtotal, group.deliveryFee, subtotal + group.deliveryFee],
      );
      const sellerOrderId = part.rows[0]?.id;
      if (!sellerOrderId) throw new Error('Seller order insert returned no row');

      await run(
        `INSERT INTO order_status_history (seller_order_id, from_status, to_status, changed_by, note)
         VALUES ($1, NULL, 'pending', $2, 'Order placed')`,
        [sellerOrderId, userId],
      );

      for (const line of group.lines) {
        const unitPrice = Number(line.price_santim);
        await run(
          `INSERT INTO order_items (seller_order_id, seller_id, product_id, product_name,
             unit_price_santim, quantity, line_total_santim)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            sellerOrderId,
            group.sellerId,
            line.product_id,
            line.name,
            unitPrice,
            line.quantity,
            unitPrice * line.quantity,
          ],
        );

        // The guard means stock can never go below zero, even if a check above is wrong.
        const taken = await run(
          `UPDATE products SET stock_quantity = stock_quantity - $2
           WHERE id = $1 AND stock_quantity >= $2 RETURNING id`,
          [line.product_id, line.quantity],
        );
        if (taken.rows.length === 0) {
          throw conflictError('An item just sold out', 'CART_CHANGED', [
            { productId: line.product_id, problem: 'insufficient_stock' },
          ]);
        }
      }
    }

    await run('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);
    return { order: await loadOrder(run, userId, orderId), created: true };
  });
}

type OrderRow = {
  id: string;
  order_number: string;
  recipient_name: string;
  phone: string;
  city: string;
  subcity: string | null;
  woreda: string | null;
  house_number: string | null;
  landmark: string;
  payment_method: string;
  items_total_santim: string;
  delivery_total_santim: string;
  total_santim: string;
  placed_at: Date;
};

type SellerOrderRow = {
  id: string;
  status: string;
  subtotal_santim: string;
  delivery_fee_santim: string;
  total_santim: string;
  status_reason: string | null;
  delivered_at: Date | null;
  cash_collected_at: Date | null;
  store_id: string;
  store_name: string;
  store_slug: string;
};

type ItemRow = {
  seller_order_id: string;
  product_id: string;
  product_name: string;
  unit_price_santim: string;
  quantity: number;
  line_total_santim: string;
};

type HistoryRow = {
  seller_order_id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: Date;
};

// Loads one order, only if it belongs to this customer.
async function loadOrder(run: Run, userId: string, orderId: string) {
  const found = await run<OrderRow>(
    `SELECT id, order_number, recipient_name, phone, city, subcity, woreda, house_number,
       landmark, payment_method, items_total_santim, delivery_total_santim, total_santim, placed_at
     FROM orders WHERE id = $1 AND customer_id = $2`,
    [orderId, userId],
  );
  const order = found.rows[0];
  if (!order) throw notFoundError('Order not found');

  const parts = await run<SellerOrderRow>(
    `SELECT so.id, so.status, so.subtotal_santim, so.delivery_fee_santim, so.total_santim,
       so.status_reason, so.delivered_at, so.cash_collected_at,
       s.id AS store_id, s.store_name, s.slug AS store_slug
     FROM seller_orders so JOIN seller_profiles s ON s.id = so.seller_id
     WHERE so.order_id = $1 ORDER BY so.id`,
    [orderId],
  );
  const ids = parts.rows.map((part) => part.id);

  const items = await run<ItemRow>(
    `SELECT seller_order_id, product_id, product_name, unit_price_santim, quantity, line_total_santim
     FROM order_items WHERE seller_order_id = ANY($1::bigint[]) ORDER BY id`,
    [ids],
  );
  const history = await run<HistoryRow>(
    `SELECT seller_order_id, from_status, to_status, note, created_at
     FROM order_status_history WHERE seller_order_id = ANY($1::bigint[]) ORDER BY id`,
    [ids],
  );

  return {
    id: order.id,
    orderNumber: order.order_number,
    paymentMethod: order.payment_method,
    placedAt: order.placed_at,
    address: {
      recipientName: order.recipient_name,
      phone: order.phone,
      city: order.city,
      subcity: order.subcity,
      woreda: order.woreda,
      houseNumber: order.house_number,
      landmark: order.landmark,
    },
    itemsTotalSantim: Number(order.items_total_santim),
    deliveryTotalSantim: Number(order.delivery_total_santim),
    totalSantim: Number(order.total_santim),
    sellerOrders: parts.rows.map((part) => ({
      id: part.id,
      status: part.status,
      statusReason: part.status_reason,
      deliveredAt: part.delivered_at,
      cashCollectedAt: part.cash_collected_at,
      store: { id: part.store_id, storeName: part.store_name, slug: part.store_slug },
      subtotalSantim: Number(part.subtotal_santim),
      deliveryFeeSantim: Number(part.delivery_fee_santim),
      totalSantim: Number(part.total_santim),
      items: items.rows
        .filter((item) => item.seller_order_id === part.id)
        .map((item) => ({
          productId: item.product_id,
          productName: item.product_name,
          unitPriceSantim: Number(item.unit_price_santim),
          quantity: item.quantity,
          lineTotalSantim: Number(item.line_total_santim),
        })),
      history: history.rows
        .filter((entry) => entry.seller_order_id === part.id)
        .map((entry) => ({
          fromStatus: entry.from_status,
          toStatus: entry.to_status,
          note: entry.note,
          createdAt: entry.created_at,
        })),
    })),
  };
}

export const getOrder = (deps: AuthDependencies, userId: string, orderId: string) =>
  loadOrder((text, values) => deps.db.query(text, values), userId, orderId);

export async function listOrders(deps: AuthDependencies, userId: string, query: ListQuery) {
  const { rows } = await deps.db.query<{
    id: string;
    order_number: string;
    total_santim: string;
    placed_at: Date;
    seller_orders: { id: string; storeName: string; status: string }[] | null;
  }>(
    `SELECT o.id, o.order_number, o.total_santim, o.placed_at,
       (SELECT json_agg(json_build_object('id', so.id::text, 'storeName', s.store_name,
                'status', so.status) ORDER BY so.id)
        FROM seller_orders so JOIN seller_profiles s ON s.id = so.seller_id
        WHERE so.order_id = o.id) AS seller_orders
     FROM orders o WHERE o.customer_id = $1
     ORDER BY o.placed_at DESC, o.id DESC LIMIT $2 OFFSET $3`,
    [userId, query.limit + 1, (query.page - 1) * query.limit],
  );

  return {
    orders: rows.slice(0, query.limit).map((row) => ({
      id: row.id,
      orderNumber: row.order_number,
      totalSantim: Number(row.total_santim),
      placedAt: row.placed_at,
      sellerOrders: row.seller_orders ?? [],
    })),
    hasMore: rows.length > query.limit,
  };
}
