import { randomBytes } from 'node:crypto';
import { withTransaction, type Run } from '../../db/transaction.ts';
import { recordAudit } from '../../lib/audit.ts';
import {
  conflictError,
  forbiddenError,
  notFoundError,
  validationError,
} from '../../lib/errors.ts';
import { hasPgCode } from '../../lib/pgErrors.ts';
import { slugify } from '../../lib/slug.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type {
  CreateProductInput,
  ImageInput,
  PublicListQuery,
  SellerListQuery,
  UpdateProductInput,
} from './schemas.ts';

const MAX_IMAGES = 8;

type ImageJson = { id: string; storageKey: string; altText: string | null; sortOrder: number };

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  price_santim: string;
  stock_quantity: number;
  status: string;
  moderation_reason: string | null;
  created_at: Date;
  category_id: string;
  category_name: string;
  category_slug: string;
  store_id: string;
  store_name: string;
  store_slug: string;
  delivery_fee_santim: string;
  images: ImageJson[];
};

type ImageRow = { id: string; storage_key: string; alt_text: string | null; sort_order: number };

const SELECT = `
  SELECT p.id, p.name, p.slug, p.description, p.price_santim, p.stock_quantity, p.status,
    p.moderation_reason, p.created_at,
    c.id AS category_id, c.name AS category_name, c.slug AS category_slug,
    s.id AS store_id, s.store_name, s.slug AS store_slug, s.delivery_fee_santim,
    COALESCE((
      SELECT json_agg(json_build_object('id', i.id::text, 'storageKey', i.storage_key,
               'altText', i.alt_text, 'sortOrder', i.sort_order) ORDER BY i.sort_order)
      FROM product_images i WHERE i.product_id = p.id
    ), '[]'::json) AS images
  FROM products p
  JOIN categories c ON c.id = p.category_id
  JOIN seller_profiles s ON s.id = p.seller_id`;

// Customers see only active products from active stores in active categories.
const PUBLIC_VISIBLE = "p.status = 'active' AND s.status = 'active' AND c.is_active";

// Sort options come from this fixed list, never from user text.
const ORDER_BY = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price_santim, p.id',
  price_desc: 'p.price_santim DESC, p.id DESC',
} as const;

const toPublic = (row: ProductRow) => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  description: row.description,
  // Prices are at most 10,000,000,000 santim, which is safe as a JavaScript number.
  priceSantim: Number(row.price_santim),
  stockQuantity: row.stock_quantity,
  inStock: row.stock_quantity > 0,
  category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
  store: {
    id: row.store_id,
    storeName: row.store_name,
    slug: row.store_slug,
    deliveryFeeSantim: Number(row.delivery_fee_santim),
  },
  images: row.images,
});

const toOwn = (row: ProductRow) => ({
  ...toPublic(row),
  status: row.status,
  moderationReason: row.moderation_reason,
  createdAt: row.created_at,
});

const toImage = (row: ImageRow) => ({
  id: row.id,
  storageKey: row.storage_key,
  altText: row.alt_text,
  sortOrder: row.sort_order,
});

const runOf =
  (deps: AuthDependencies): Run =>
  (text, values) =>
    deps.db.query(text, values);

const offsetOf = (query: { page: number; limit: number }) => (query.page - 1) * query.limit;

// ---- Seller helpers ----

// The seller's store comes from the logged-in user, never from the request.
async function requireStore(run: Run, userId: string, mustBeActive: boolean) {
  const { rows } = await run<{ id: string; status: string }>(
    'SELECT id, status FROM seller_profiles WHERE user_id = $1',
    [userId],
  );
  const store = rows[0];
  if (!store) throw notFoundError('You do not have a store');
  if (mustBeActive && store.status !== 'active') throw forbiddenError('Your store is suspended');
  return store;
}

type LockedProduct = {
  id: string;
  status: string;
  category_id: string;
  name: string;
  description: string;
  price_santim: string;
  stock_quantity: number;
};

// Finds the product only inside the seller's own store, and locks it.
async function lockOwnProduct(run: Run, storeId: string, productId: string) {
  const { rows } = await run<LockedProduct>(
    `SELECT id, status, category_id, name, description, price_santim, stock_quantity
     FROM products WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
    [productId, storeId],
  );
  const product = rows[0];
  if (!product) throw notFoundError('Product not found');
  if (product.status === 'suspended') throw forbiddenError('This product is suspended');
  return product;
}

async function assertActiveCategory(run: Run, categoryId: string) {
  const { rows } = await run('SELECT 1 FROM categories WHERE id = $1 AND is_active', [categoryId]);
  if (rows.length === 0) {
    throw validationError([{ field: 'body.categoryId', message: 'Category not found' }]);
  }
}

async function getOwnById(run: Run, storeId: string, productId: string) {
  const { rows } = await run<ProductRow>(`${SELECT} WHERE p.id = $1 AND p.seller_id = $2`, [
    productId,
    storeId,
  ]);
  const row = rows[0];
  if (!row) throw notFoundError('Product not found');
  return toOwn(row);
}

// ---- Seller products ----

export async function createProduct(deps: AuthDependencies, userId: string, input: CreateProductInput) {
  return withTransaction(deps.db, async (run) => {
    const store = await requireStore(run, userId, true);
    await assertActiveCategory(run, input.categoryId);

    // A random suffix keeps slugs unique, even for names without Latin letters.
    const slug = `${slugify(input.name, 80) || 'product'}-${randomBytes(3).toString('hex')}`;
    const { rows } = await run<{ id: string }>(
      `INSERT INTO products (seller_id, category_id, name, slug, description,
         price_santim, stock_quantity, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        store.id,
        input.categoryId,
        input.name,
        slug,
        input.description,
        input.priceSantim,
        input.stockQuantity,
        input.status,
      ],
    );
    const created = rows[0];
    if (!created) throw new Error('Insert returned no row');

    return getOwnById(run, store.id, created.id);
  });
}

export async function listOwn(deps: AuthDependencies, userId: string, query: SellerListQuery) {
  const run = runOf(deps);
  const store = await requireStore(run, userId, false);

  const { rows } = await run<ProductRow>(
    `${SELECT} WHERE p.seller_id = $1 AND ($2::text IS NULL OR p.status = $2)
     ORDER BY p.created_at DESC, p.id DESC LIMIT $3 OFFSET $4`,
    [store.id, query.status ?? null, query.limit + 1, offsetOf(query)],
  );
  return { products: rows.slice(0, query.limit).map(toOwn), hasMore: rows.length > query.limit };
}

export async function getOwn(deps: AuthDependencies, userId: string, productId: string) {
  const run = runOf(deps);
  const store = await requireStore(run, userId, false);
  return getOwnById(run, store.id, productId);
}

export async function updateProduct(
  deps: AuthDependencies,
  userId: string,
  productId: string,
  input: UpdateProductInput,
) {
  return withTransaction(deps.db, async (run) => {
    const store = await requireStore(run, userId, true);
    const current = await lockOwnProduct(run, store.id, productId);

    if (input.categoryId !== undefined && input.categoryId !== current.category_id) {
      await assertActiveCategory(run, input.categoryId);
    }

    await run(
      `UPDATE products
       SET category_id = $3, name = $4, description = $5, price_santim = $6,
           stock_quantity = $7, status = $8
       WHERE id = $1 AND seller_id = $2`,
      [
        productId,
        store.id,
        input.categoryId ?? current.category_id,
        input.name ?? current.name,
        input.description ?? current.description,
        input.priceSantim ?? Number(current.price_santim),
        input.stockQuantity ?? current.stock_quantity,
        input.status ?? current.status,
      ],
    );
    return getOwnById(run, store.id, productId);
  });
}

// ---- Images ----

export async function addImage(
  deps: AuthDependencies,
  userId: string,
  productId: string,
  input: ImageInput,
) {
  try {
    return await withTransaction(deps.db, async (run) => {
      const store = await requireStore(run, userId, true);
      // The lock makes two simultaneous uploads take turns.
      await lockOwnProduct(run, store.id, productId);

      const { rows: counts } = await run<{ total: number; next: number }>(
        `SELECT count(*)::int AS total, COALESCE(max(sort_order), -1) + 1 AS next
         FROM product_images WHERE product_id = $1`,
        [productId],
      );
      const { total = 0, next = 0 } = counts[0] ?? {};
      if (total >= MAX_IMAGES) {
        throw conflictError(`A product can have at most ${MAX_IMAGES} images`, 'IMAGE_LIMIT');
      }

      const { rows } = await run<ImageRow>(
        `INSERT INTO product_images (product_id, storage_key, alt_text, sort_order)
         VALUES ($1, $2, $3, $4) RETURNING id, storage_key, alt_text, sort_order`,
        [productId, input.storageKey, input.altText ?? null, next],
      );
      const image = rows[0];
      if (!image) throw new Error('Insert returned no row');
      return toImage(image);
    });
  } catch (error) {
    if (hasPgCode(error, '23505')) {
      throw conflictError('This image is already in use', 'IMAGE_EXISTS');
    }
    throw error;
  }
}

export async function deleteImage(
  deps: AuthDependencies,
  userId: string,
  productId: string,
  imageId: string,
) {
  return withTransaction(deps.db, async (run) => {
    const store = await requireStore(run, userId, true);
    await lockOwnProduct(run, store.id, productId);

    const { rows } = await run(
      'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING id',
      [imageId, productId],
    );
    if (rows.length === 0) throw notFoundError('Image not found');
    return { deleted: true };
  });
}

export async function reorderImages(
  deps: AuthDependencies,
  userId: string,
  productId: string,
  imageIds: string[],
) {
  return withTransaction(deps.db, async (run) => {
    const store = await requireStore(run, userId, true);
    await lockOwnProduct(run, store.id, productId);

    const { rows } = await run<{ id: string }>('SELECT id FROM product_images WHERE product_id = $1', [
      productId,
    ]);
    const existing = new Set(rows.map((row) => row.id));
    const complete =
      new Set(imageIds).size === imageIds.length &&
      imageIds.length === existing.size &&
      imageIds.every((id) => existing.has(id));
    if (!complete) {
      throw validationError([
        { field: 'body.imageIds', message: 'List every image of this product exactly once' },
      ]);
    }

    // Positions are checked when the transaction commits, so images can swap places.
    await run('SET CONSTRAINTS product_images_position_key DEFERRED');
    for (const [index, id] of imageIds.entries()) {
      await run('UPDATE product_images SET sort_order = $2 WHERE id = $1 AND product_id = $3', [
        id,
        index,
        productId,
      ]);
    }

    const ordered = await run<ImageRow>(
      `SELECT id, storage_key, alt_text, sort_order FROM product_images
       WHERE product_id = $1 ORDER BY sort_order`,
      [productId],
    );
    return ordered.rows.map(toImage);
  });
}

// ---- Public catalog ----

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

export async function listPublic(deps: AuthDependencies, query: PublicListQuery) {
  const where = [PUBLIC_VISIBLE];
  const params: unknown[] = [];
  const add = (condition: string, value: unknown) => {
    params.push(value);
    where.push(condition.replace('?', `$${params.length}`));
  };

  if (query.q) add('p.name ILIKE ?', `%${escapeLike(query.q)}%`);
  if (query.categoryId) add('p.category_id = ?', query.categoryId);
  if (query.storeSlug) add('s.slug = ?', query.storeSlug);
  if (query.minPrice !== undefined) add('p.price_santim >= ?', query.minPrice);
  if (query.maxPrice !== undefined) add('p.price_santim <= ?', query.maxPrice);

  params.push(query.limit + 1, offsetOf(query));
  const { rows } = await deps.db.query<ProductRow>(
    `${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${ORDER_BY[query.sort]}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { products: rows.slice(0, query.limit).map(toPublic), hasMore: rows.length > query.limit };
}

export async function getPublic(deps: AuthDependencies, productId: string) {
  const { rows } = await deps.db.query<ProductRow>(
    `${SELECT} WHERE p.id = $1 AND ${PUBLIC_VISIBLE}`,
    [productId],
  );
  const row = rows[0];
  if (!row) throw notFoundError('Product not found');
  return toPublic(row);
}

// ---- Admin moderation ----

export async function suspendProduct(
  deps: AuthDependencies,
  adminId: string,
  productId: string,
  reason: string,
) {
  return withTransaction(deps.db, async (run) => {
    const { rows } = await run<{ status: string }>(
      'SELECT status FROM products WHERE id = $1 FOR UPDATE',
      [productId],
    );
    const product = rows[0];
    if (!product) throw notFoundError('Product not found');
    if (product.status === 'suspended') throw conflictError('Product is already suspended', 'NO_CHANGE');

    await run("UPDATE products SET status = 'suspended', moderation_reason = $2 WHERE id = $1", [
      productId,
      reason,
    ]);
    await recordAudit(run, {
      actorId: adminId,
      action: 'product.suspend',
      targetType: 'product',
      targetId: productId,
      details: { reason },
    });
    return { productId, status: 'suspended' };
  });
}

// A reactivated product goes back to draft, so the seller decides when to publish.
export async function reactivateProduct(deps: AuthDependencies, adminId: string, productId: string) {
  return withTransaction(deps.db, async (run) => {
    const { rows } = await run<{ status: string }>(
      'SELECT status FROM products WHERE id = $1 FOR UPDATE',
      [productId],
    );
    const product = rows[0];
    if (!product) throw notFoundError('Product not found');
    if (product.status !== 'suspended') throw conflictError('Product is not suspended', 'NO_CHANGE');

    await run("UPDATE products SET status = 'draft', moderation_reason = NULL WHERE id = $1", [
      productId,
    ]);
    await recordAudit(run, {
      actorId: adminId,
      action: 'product.reactivate',
      targetType: 'product',
      targetId: productId,
    });
    return { productId, status: 'draft' };
  });
}
