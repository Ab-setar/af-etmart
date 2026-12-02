import { withTransaction, type Run } from '../../db/transaction.ts';
import { AppError, conflictError, notFoundError, validationError } from '../../lib/errors.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { AddItemInput } from './schemas.ts';

const MAX_QUANTITY = 99;
const MAX_LINES = 50;

type CartRow = {
  product_id: string;
  quantity: number;
  name: string;
  slug: string;
  price_santim: string;
  stock_quantity: number;
  available: boolean;
  store_id: string;
  store_name: string;
  store_slug: string;
  delivery_fee_santim: string;
  image_key: string | null;
};

type Issue = 'unavailable' | 'insufficient_stock' | null;

// Prices come from the products table every time, never from the client.
// All money is whole santim: at most 10,000,000,000 x 99 x 50 lines, far below the
// largest safe JavaScript integer, so plain integer arithmetic is exact.
export async function getCart(run: Run, userId: string) {
  const { rows } = await run<CartRow>(
    `SELECT ci.product_id, ci.quantity, p.name, p.slug, p.price_santim, p.stock_quantity,
       (p.status = 'active' AND s.status = 'active' AND c.is_active) AS available,
       s.id AS store_id, s.store_name, s.slug AS store_slug, s.delivery_fee_santim,
       (SELECT i.storage_key FROM product_images i
         WHERE i.product_id = p.id ORDER BY i.sort_order LIMIT 1) AS image_key
     FROM carts ct
     JOIN cart_items ci ON ci.cart_id = ct.id
     JOIN products p ON p.id = ci.product_id
     JOIN seller_profiles s ON s.id = p.seller_id
     JOIN categories c ON c.id = p.category_id
     WHERE ct.user_id = $1
     ORDER BY s.id, ci.created_at, ci.id`,
    [userId],
  );

  const groups = new Map<
    string,
    {
      store: { id: string; storeName: string; slug: string; deliveryFeeSantim: number };
      items: {
        productId: string;
        name: string;
        slug: string;
        imageKey: string | null;
        unitPriceSantim: number;
        quantity: number;
        lineTotalSantim: number;
        stockQuantity: number;
        issue: Issue;
      }[];
    }
  >();

  for (const row of rows) {
    const unitPriceSantim = Number(row.price_santim);
    const issue: Issue = !row.available
      ? 'unavailable'
      : row.quantity > row.stock_quantity
        ? 'insufficient_stock'
        : null;

    let group = groups.get(row.store_id);
    if (!group) {
      group = {
        store: {
          id: row.store_id,
          storeName: row.store_name,
          slug: row.store_slug,
          deliveryFeeSantim: Number(row.delivery_fee_santim),
        },
        items: [],
      };
      groups.set(row.store_id, group);
    }
    group.items.push({
      productId: row.product_id,
      name: row.name,
      slug: row.slug,
      imageKey: row.image_key,
      unitPriceSantim,
      quantity: row.quantity,
      lineTotalSantim: unitPriceSantim * row.quantity,
      stockQuantity: row.stock_quantity,
      issue,
    });
  }

  // Only items without a problem are counted. A seller's delivery fee applies
  // once, and only when at least one of their items can be bought.
  const sellers = [...groups.values()].map((group) => {
    const subtotalSantim = group.items
      .filter((item) => item.issue === null)
      .reduce((sum, item) => sum + item.lineTotalSantim, 0);
    const deliveryFeeSantim = subtotalSantim > 0 ? group.store.deliveryFeeSantim : 0;
    return { ...group, subtotalSantim, deliveryFeeSantim, totalSantim: subtotalSantim + deliveryFeeSantim };
  });

  const itemsTotalSantim = sellers.reduce((sum, seller) => sum + seller.subtotalSantim, 0);
  const deliveryTotalSantim = sellers.reduce((sum, seller) => sum + seller.deliveryFeeSantim, 0);

  return {
    sellers,
    totals: {
      itemsTotalSantim,
      deliveryTotalSantim,
      totalSantim: itemsTotalSantim + deliveryTotalSantim,
    },
  };
}

// Finds a product the user may buy now. Returns its stock.
async function findBuyable(run: Run, userId: string, productId: string): Promise<number> {
  const { rows } = await run<{ stock_quantity: number; owner_id: string }>(
    `SELECT p.stock_quantity, s.user_id AS owner_id
     FROM products p
     JOIN seller_profiles s ON s.id = p.seller_id
     JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1 AND p.status = 'active' AND s.status = 'active' AND c.is_active`,
    [productId],
  );
  const product = rows[0];
  if (!product) throw notFoundError('Product not found');
  if (product.owner_id === userId) {
    throw new AppError(403, 'OWN_PRODUCT', 'You cannot buy your own products');
  }
  return product.stock_quantity;
}

// Creates the cart if needed. The row stays locked until the transaction ends,
// so one person's cart changes take turns.
async function lockCart(run: Run, userId: string): Promise<string> {
  const { rows } = await run<{ id: string }>(
    `INSERT INTO carts (user_id) VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id`,
    [userId],
  );
  const cart = rows[0];
  if (!cart) throw new Error('Cart lookup returned no row');
  return cart.id;
}

const insufficientStock = (stock: number) =>
  conflictError(`Only ${stock} in stock`, 'INSUFFICIENT_STOCK', { stockQuantity: stock });

export async function view(deps: AuthDependencies, userId: string) {
  return getCart(
    (text, values) => deps.db.query(text, values),
    userId,
  );
}

export async function addItem(deps: AuthDependencies, userId: string, input: AddItemInput) {
  return withTransaction(deps.db, async (run) => {
    const stock = await findBuyable(run, userId, input.productId);
    const cartId = await lockCart(run, userId);

    const { rows } = await run<{ quantity: number }>(
      'SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2',
      [cartId, input.productId],
    );
    const existing = rows[0];
    const quantity = (existing?.quantity ?? 0) + input.quantity;

    if (quantity > MAX_QUANTITY) {
      throw validationError([
        { field: 'body.quantity', message: `At most ${MAX_QUANTITY} of one product` },
      ]);
    }
    if (quantity > stock) throw insufficientStock(stock);

    if (!existing) {
      const { rows: counts } = await run<{ total: number }>(
        'SELECT count(*)::int AS total FROM cart_items WHERE cart_id = $1',
        [cartId],
      );
      if ((counts[0]?.total ?? 0) >= MAX_LINES) {
        throw conflictError(`A cart can hold at most ${MAX_LINES} products`, 'CART_LIMIT');
      }
    }

    await run(
      `INSERT INTO cart_items (cart_id, product_id, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
      [cartId, input.productId, quantity],
    );
    return getCart(run, userId);
  });
}

export async function setQuantity(
  deps: AuthDependencies,
  userId: string,
  productId: string,
  quantity: number,
) {
  return withTransaction(deps.db, async (run) => {
    const stock = await findBuyable(run, userId, productId);
    const cartId = await lockCart(run, userId);
    if (quantity > stock) throw insufficientStock(stock);

    const { rows } = await run(
      'UPDATE cart_items SET quantity = $3 WHERE cart_id = $1 AND product_id = $2 RETURNING id',
      [cartId, productId, quantity],
    );
    if (rows.length === 0) throw notFoundError('That product is not in your cart');
    return getCart(run, userId);
  });
}

export async function removeItem(deps: AuthDependencies, userId: string, productId: string) {
  return withTransaction(deps.db, async (run) => {
    await run(
      `DELETE FROM cart_items WHERE product_id = $2
         AND cart_id = (SELECT id FROM carts WHERE user_id = $1)`,
      [userId, productId],
    );
    return getCart(run, userId);
  });
}

export async function clear(deps: AuthDependencies, userId: string) {
  return withTransaction(deps.db, async (run) => {
    await run('DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE user_id = $1)', [
      userId,
    ]);
    return getCart(run, userId);
  });
}
