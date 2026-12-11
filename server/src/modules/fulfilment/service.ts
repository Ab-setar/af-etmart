import type { Pool } from 'pg';
import { withTransaction, type Run } from '../../db/transaction.ts';
import { recordAudit } from '../../lib/audit.ts';
import { AppError, conflictError, notFoundError, validationError } from '../../lib/errors.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { getOrder } from '../orders/service.ts';
import type { CustomerCancelBody, OrdersQuery, ReasonBody, SellerStatusBody, UsersQuery } from './schemas.ts';

// What a seller may do to an order of their own store.
const SELLER_MOVES: Record<string, readonly string[]> = {
  pending: ['confirmed', 'rejected'],
  confirmed: ['dispatched', 'cancelled'],
  dispatched: ['delivered', 'delivery_failed'],
  delivery_failed: ['dispatched', 'cancelled'],
};
const ADMIN_CAN_CANCEL = ['pending', 'confirmed', 'dispatched', 'delivery_failed'];
const NEEDS_REASON = new Set(['rejected', 'cancelled', 'delivery_failed']);
const RESTORES_STOCK = new Set(['rejected', 'cancelled']);

type Move = {
  sellerOrderId: string;
  to: string;
  actorId: string | null;
  reason: string | null;
  canMove: (from: string) => boolean;
  sellerId?: string;
};

// The one place where a seller order changes status.
// The row is locked, the change only applies if the status is still what we read,
// and stock is returned exactly once because rejected/cancelled can never be left again.
async function move(run: Run, change: Move): Promise<void> {
  const found = await run<{ status: string; seller_id: string }>(
    'SELECT status, seller_id FROM seller_orders WHERE id = $1 FOR UPDATE',
    [change.sellerOrderId],
  );
  const row = found.rows[0];
  if (!row || (change.sellerId !== undefined && row.seller_id !== change.sellerId)) {
    throw notFoundError('Order not found');
  }
  if (NEEDS_REASON.has(change.to) && !change.reason) {
    throw validationError([{ field: 'body.reason', message: 'A reason is required' }]);
  }
  if (!change.canMove(row.status)) {
    throw conflictError(
      `An order that is ${row.status} cannot become ${change.to}`,
      'INVALID_TRANSITION',
    );
  }

  const updated = await run(
    `UPDATE seller_orders SET status = $2::text, status_reason = $3::text,
       delivered_at = CASE WHEN $2::text = 'delivered' THEN now() END,
       cash_collected_at = CASE WHEN $2::text = 'delivered' THEN now() END,
       cash_recorded_by = CASE WHEN $2::text = 'delivered' THEN $5::bigint END
     WHERE id = $1 AND status = $4 RETURNING id`,
    [change.sellerOrderId, change.to, change.reason, row.status, change.actorId],
  );
  if (updated.rows.length === 0) {
    throw conflictError('The order was changed by someone else', 'INVALID_TRANSITION');
  }

  await run(
    `INSERT INTO order_status_history (seller_order_id, from_status, to_status, changed_by, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [change.sellerOrderId, row.status, change.to, change.actorId, change.reason],
  );

  if (RESTORES_STOCK.has(change.to)) {
    const items = await run<{ product_id: string; quantity: number }>(
      'SELECT product_id, quantity FROM order_items WHERE seller_order_id = $1 ORDER BY product_id',
      [change.sellerOrderId],
    );
    for (const item of items.rows) {
      await run('UPDATE products SET stock_quantity = stock_quantity + $2 WHERE id = $1', [
        item.product_id,
        item.quantity,
      ]);
    }
  }
}

async function sellerStore(deps: AuthDependencies, userId: string) {
  const { rows } = await deps.db.query<{ id: string; status: string }>(
    'SELECT id, status FROM seller_profiles WHERE user_id = $1',
    [userId],
  );
  const store = rows[0];
  if (!store) throw new AppError(403, 'NOT_A_SELLER', 'You do not have a store');
  return store;
}

type ViewRow = {
  id: string;
  order_number: string;
  status: string;
  status_reason: string | null;
  subtotal_santim: string;
  delivery_fee_santim: string;
  total_santim: string;
  delivered_at: Date | null;
  cash_collected_at: Date | null;
  created_at: Date;
  recipient_name: string;
  phone: string;
  city: string;
  subcity: string | null;
  woreda: string | null;
  house_number: string | null;
  landmark: string;
  store_id: string;
  store_name: string;
};

// sellerId null means "any store" (administrators only).
async function loadView(run: Run, sellerOrderId: string, sellerId: string | null) {
  const found = await run<ViewRow>(
    `SELECT so.id, o.order_number, so.status, so.status_reason, so.subtotal_santim,
       so.delivery_fee_santim, so.total_santim, so.delivered_at, so.cash_collected_at,
       so.created_at, o.recipient_name, o.phone, o.city, o.subcity, o.woreda, o.house_number,
       o.landmark, s.id AS store_id, s.store_name
     FROM seller_orders so
     JOIN orders o ON o.id = so.order_id
     JOIN seller_profiles s ON s.id = so.seller_id
     WHERE so.id = $1 AND ($2::bigint IS NULL OR so.seller_id = $2)`,
    [sellerOrderId, sellerId],
  );
  const row = found.rows[0];
  if (!row) throw notFoundError('Order not found');

  const items = await run<{
    product_id: string;
    product_name: string;
    unit_price_santim: string;
    quantity: number;
    line_total_santim: string;
  }>(
    `SELECT product_id, product_name, unit_price_santim, quantity, line_total_santim
     FROM order_items WHERE seller_order_id = $1 ORDER BY id`,
    [sellerOrderId],
  );
  const history = await run<{
    from_status: string | null;
    to_status: string;
    note: string | null;
    created_at: Date;
  }>(
    `SELECT from_status, to_status, note, created_at
     FROM order_status_history WHERE seller_order_id = $1 ORDER BY id`,
    [sellerOrderId],
  );

  return {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    statusReason: row.status_reason,
    subtotalSantim: Number(row.subtotal_santim),
    deliveryFeeSantim: Number(row.delivery_fee_santim),
    totalSantim: Number(row.total_santim),
    deliveredAt: row.delivered_at,
    cashCollectedAt: row.cash_collected_at,
    createdAt: row.created_at,
    store: { id: row.store_id, storeName: row.store_name },
    delivery: {
      recipientName: row.recipient_name,
      phone: row.phone,
      city: row.city,
      subcity: row.subcity,
      woreda: row.woreda,
      houseNumber: row.house_number,
      landmark: row.landmark,
    },
    items: items.rows.map((item) => ({
      productId: item.product_id,
      productName: item.product_name,
      unitPriceSantim: Number(item.unit_price_santim),
      quantity: item.quantity,
      lineTotalSantim: Number(item.line_total_santim),
    })),
    history: history.rows.map((entry) => ({
      fromStatus: entry.from_status,
      toStatus: entry.to_status,
      note: entry.note,
      createdAt: entry.created_at,
    })),
  };
}

async function listParts(deps: AuthDependencies, sellerId: string | null, query: OrdersQuery) {
  const { rows } = await deps.db.query<{
    id: string;
    order_number: string;
    status: string;
    total_santim: string;
    created_at: Date;
    recipient_name: string;
    store_name: string;
    item_count: number;
  }>(
    `SELECT so.id, o.order_number, so.status, so.total_santim, so.created_at, o.recipient_name,
       s.store_name,
       (SELECT coalesce(sum(oi.quantity), 0)::int FROM order_items oi
         WHERE oi.seller_order_id = so.id) AS item_count
     FROM seller_orders so
     JOIN orders o ON o.id = so.order_id
     JOIN seller_profiles s ON s.id = so.seller_id
     WHERE ($1::bigint IS NULL OR so.seller_id = $1) AND ($2::text IS NULL OR so.status = $2)
     ORDER BY so.created_at DESC, so.id DESC LIMIT $3 OFFSET $4`,
    [sellerId, query.status ?? null, query.limit + 1, (query.page - 1) * query.limit],
  );
  return {
    orders: rows.slice(0, query.limit).map((row) => ({
      id: row.id,
      orderNumber: row.order_number,
      status: row.status,
      totalSantim: Number(row.total_santim),
      itemCount: row.item_count,
      recipientName: row.recipient_name,
      storeName: row.store_name,
      createdAt: row.created_at,
    })),
    hasMore: rows.length > query.limit,
  };
}

export async function sellerList(deps: AuthDependencies, userId: string, query: OrdersQuery) {
  const store = await sellerStore(deps, userId);
  return listParts(deps, store.id, query);
}

export async function sellerGet(deps: AuthDependencies, userId: string, id: string) {
  const store = await sellerStore(deps, userId);
  return loadView((text, values) => deps.db.query(text, values), id, store.id);
}

export async function sellerChangeStatus(
  deps: AuthDependencies,
  userId: string,
  id: string,
  input: SellerStatusBody,
) {
  const store = await sellerStore(deps, userId);
  if (store.status !== 'active') {
    throw new AppError(403, 'STORE_SUSPENDED', 'Your store is suspended');
  }
  return withTransaction(deps.db, async (run) => {
    await move(run, {
      sellerOrderId: id,
      to: input.status,
      actorId: userId,
      reason: input.reason ?? null,
      sellerId: store.id,
      canMove: (from) => SELLER_MOVES[from]?.includes(input.status) ?? false,
    });
    return loadView(run, id, store.id);
  });
}

// A customer can cancel every part of their order that the sellers have not confirmed yet.
export async function customerCancel(
  deps: AuthDependencies,
  userId: string,
  orderId: string,
  input: CustomerCancelBody,
) {
  await withTransaction(deps.db, async (run) => {
    const owned = await run<{ id: string }>('SELECT id FROM orders WHERE id = $1 AND customer_id = $2', [
      orderId,
      userId,
    ]);
    if (owned.rows.length === 0) throw notFoundError('Order not found');

    const parts = await run<{ id: string }>(
      `SELECT id FROM seller_orders WHERE order_id = $1 AND status = 'pending' ORDER BY id`,
      [orderId],
    );
    if (parts.rows.length === 0) {
      throw conflictError(
        'Only orders that are not yet confirmed can be cancelled',
        'NOT_CANCELLABLE',
      );
    }
    for (const part of parts.rows) {
      await move(run, {
        sellerOrderId: part.id,
        to: 'cancelled',
        actorId: userId,
        reason: input.reason ?? 'Cancelled by the customer',
        canMove: (from) => from === 'pending',
      });
    }
  });
  return getOrder(deps, userId, orderId);
}

export const adminList = (deps: AuthDependencies, query: OrdersQuery) =>
  listParts(deps, null, query);

export const adminGet = (deps: AuthDependencies, id: string) =>
  loadView((text, values) => deps.db.query(text, values), id, null);

export async function adminCancel(
  deps: AuthDependencies,
  adminId: string,
  id: string,
  input: ReasonBody,
) {
  return withTransaction(deps.db, async (run) => {
    await move(run, {
      sellerOrderId: id,
      to: 'cancelled',
      actorId: adminId,
      reason: input.reason,
      canMove: (from) => ADMIN_CAN_CANCEL.includes(from),
    });
    await recordAudit(run, {
      actorId: adminId,
      action: 'seller_order.cancel',
      targetType: 'seller_order',
      targetId: id,
      details: { reason: input.reason },
    });
    return loadView(run, id, null);
  });
}

export async function listUsers(deps: AuthDependencies, query: UsersQuery) {
  const { rows } = await deps.db.query<{
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    role: string;
    status: string;
    created_at: Date;
  }>(
    `SELECT id, full_name, email, phone, role, status, created_at FROM users
     WHERE ($1::text IS NULL OR role = $1) AND ($2::text IS NULL OR status = $2)
     ORDER BY id DESC LIMIT $3 OFFSET $4`,
    [query.role ?? null, query.status ?? null, query.limit + 1, (query.page - 1) * query.limit],
  );
  return {
    users: rows.slice(0, query.limit).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      status: row.status,
      createdAt: row.created_at,
    })),
    hasMore: rows.length > query.limit,
  };
}

export async function setUserStatus(
  deps: AuthDependencies,
  adminId: string,
  targetId: string,
  to: 'suspended' | 'active',
  reason: string | null,
) {
  return withTransaction(deps.db, async (run) => {
    if (targetId === adminId) {
      throw conflictError('You cannot change your own status', 'CANNOT_CHANGE_SELF');
    }
    const found = await run<{ role: string; status: string }>(
      'SELECT role, status FROM users WHERE id = $1 FOR UPDATE',
      [targetId],
    );
    const target = found.rows[0];
    if (!target) throw notFoundError('User not found');
    if (target.role === 'admin') {
      throw new AppError(403, 'ADMIN_PROTECTED', 'Administrators cannot be changed here');
    }
    const required = to === 'suspended' ? 'active' : 'suspended';
    if (target.status !== required) {
      throw conflictError(`This user is ${target.status}`, 'INVALID_STATUS');
    }

    await run('UPDATE users SET status = $2 WHERE id = $1', [targetId, to]);
    if (to === 'suspended') {
      // Suspended users cannot get new access tokens.
      await run('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [
        targetId,
      ]);
    }
    if (to === 'suspended' && target.role === 'seller') {
      // A suspended seller must not keep selling. Reactivating the user does not
      // reopen the store: an administrator does that on purpose.
      const stores = await run<{ id: string }>(
        "UPDATE seller_profiles SET status = 'suspended' WHERE user_id = $1 AND status = 'active' RETURNING id",
        [targetId],
      );
      for (const store of stores.rows) {
        await recordAudit(run, {
          actorId: adminId,
          action: 'store.suspend',
          targetType: 'store',
          targetId: store.id,
          details: { reason: 'Seller account suspended', userId: targetId },
        });
      }
    }
    await recordAudit(run, {
      actorId: adminId,
      action: to === 'suspended' ? 'user.suspend' : 'user.reactivate',
      targetType: 'user',
      targetId,
      details: reason ? { reason } : {},
    });
    return { id: targetId, status: to };
  });
}

export const PENDING_ORDER_HOURS = 48;

// Cancels seller orders the seller did not confirm in time and returns their stock.
// Each order has its own transaction, so one problem never blocks the rest, and two
// servers running this at once cannot cancel the same order twice (the row is locked).
export async function expireStaleOrders(
  db: Pick<Pool, 'query' | 'connect'>,
  hours = PENDING_ORDER_HOURS,
  limit = 100,
): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM seller_orders
     WHERE status = 'pending' AND created_at < now() - make_interval(hours => $1::int)
     ORDER BY id LIMIT $2`,
    [hours, limit],
  );

  let expired = 0;
  for (const row of rows) {
    try {
      await withTransaction(db, async (run) => {
        await move(run, {
          sellerOrderId: row.id,
          to: 'cancelled',
          actorId: null,
          reason: `Not confirmed by the seller within ${hours} hours`,
          canMove: (from) => from === 'pending',
        });
      });
      expired += 1;
    } catch (error) {
      // Someone confirmed or cancelled it in the meantime: skip it.
      if (!(error instanceof AppError)) throw error;
    }
  }
  return expired;
}
