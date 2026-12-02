import { withTransaction } from '../../db/transaction.ts';
import { recordAudit } from '../../lib/audit.ts';
import { conflictError, forbiddenError, notFoundError } from '../../lib/errors.ts';
import { hasPgCode } from '../../lib/pgErrors.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { AdminListQuery, PublicListQuery, UpdateStoreInput } from './schemas.ts';

type StoreRow = {
  id: string;
  store_name: string;
  slug: string;
  description: string | null;
  public_phone: string;
  public_email: string | null;
  physical_address: string;
  legal_name: string;
  tin_number: string;
  license_number: string;
  delivery_fee_santim: string;
  delivery_note: string | null;
  status: string;
  created_at: Date;
};

const COLUMNS = `id, store_name, slug, description, public_phone, public_email, physical_address,
  legal_name, tin_number, license_number, delivery_fee_santim, delivery_note, status, created_at`;

// What customers may see. Legal name, TIN and license stay private.
const toPublicStore = (row: StoreRow) => ({
  id: row.id,
  storeName: row.store_name,
  slug: row.slug,
  description: row.description,
  publicPhone: row.public_phone,
  publicEmail: row.public_email,
  physicalAddress: row.physical_address,
  // Fees are at most 10,000,000,000 santim, which is safe as a JavaScript number.
  deliveryFeeSantim: Number(row.delivery_fee_santim),
  deliveryNote: row.delivery_note,
});

// For the store's owner and admins.
const toFullStore = (row: StoreRow) => ({
  ...toPublicStore(row),
  status: row.status,
  legalName: row.legal_name,
  tinNumber: row.tin_number,
  licenseNumber: row.license_number,
  createdAt: row.created_at,
});

export async function listPublic(deps: AuthDependencies, query: PublicListQuery) {
  const { rows } = await deps.db.query<StoreRow>(
    `SELECT ${COLUMNS} FROM seller_profiles WHERE status = 'active'
     ORDER BY store_name, id LIMIT $1 OFFSET $2`,
    [query.limit, (query.page - 1) * query.limit],
  );
  return rows.map(toPublicStore);
}

export async function getPublic(deps: AuthDependencies, slug: string) {
  const { rows } = await deps.db.query<StoreRow>(
    `SELECT ${COLUMNS} FROM seller_profiles WHERE slug = $1 AND status = 'active'`,
    [slug],
  );
  const store = rows[0];
  if (!store) throw notFoundError('Store not found');
  return toPublicStore(store);
}

// The store is found from the logged-in user, never from an ID sent by the client.
export async function getOwn(deps: AuthDependencies, userId: string) {
  const { rows } = await deps.db.query<StoreRow>(
    `SELECT ${COLUMNS} FROM seller_profiles WHERE user_id = $1`,
    [userId],
  );
  const store = rows[0];
  if (!store) throw notFoundError('You do not have a store');
  return toFullStore(store);
}

export async function updateOwn(deps: AuthDependencies, userId: string, input: UpdateStoreInput) {
  try {
    return await withTransaction(deps.db, async (run) => {
      const found = await run<StoreRow>(
        `SELECT ${COLUMNS} FROM seller_profiles WHERE user_id = $1 FOR UPDATE`,
        [userId],
      );
      const store = found.rows[0];
      if (!store) throw notFoundError('You do not have a store');
      if (store.status !== 'active') throw forbiddenError('Your store is suspended');

      // A field that is missing stays as it is; null clears an optional field.
      const pick = <T>(value: T | undefined, current: T): T =>
        value === undefined ? current : value;

      const updated = await run<StoreRow>(
        `UPDATE seller_profiles
         SET store_name = $2, description = $3, public_phone = $4, public_email = $5,
             physical_address = $6, delivery_fee_santim = $7, delivery_note = $8
         WHERE id = $1 RETURNING ${COLUMNS}`,
        [
          store.id,
          pick(input.storeName, store.store_name),
          pick(input.description, store.description),
          pick(input.publicPhone, store.public_phone),
          pick(input.publicEmail, store.public_email),
          pick(input.physicalAddress, store.physical_address),
          pick(input.deliveryFeeSantim, Number(store.delivery_fee_santim)),
          pick(input.deliveryNote, store.delivery_note),
        ],
      );
      const row = updated.rows[0];
      if (!row) throw new Error('Update returned no row');
      return toFullStore(row);
    });
  } catch (error) {
    if (hasPgCode(error, '23505')) {
      throw conflictError('That store name is already taken', 'STORE_NAME_TAKEN');
    }
    throw error;
  }
}

export async function listForAdmin(deps: AuthDependencies, query: AdminListQuery) {
  const { rows } = await deps.db.query<StoreRow>(
    `SELECT ${COLUMNS} FROM seller_profiles
     WHERE ($1::text IS NULL OR status = $1)
     ORDER BY created_at, id LIMIT $2 OFFSET $3`,
    [query.status ?? null, query.limit, (query.page - 1) * query.limit],
  );
  return rows.map(toFullStore);
}

export async function setStatus(
  deps: AuthDependencies,
  adminId: string,
  id: string,
  status: 'active' | 'suspended',
  reason?: string,
) {
  return withTransaction(deps.db, async (run) => {
    const found = await run<StoreRow>(`SELECT ${COLUMNS} FROM seller_profiles WHERE id = $1 FOR UPDATE`, [
      id,
    ]);
    const store = found.rows[0];
    if (!store) throw notFoundError('Store not found');
    if (store.status === status) throw conflictError(`Store is already ${status}`, 'NO_CHANGE');

    await run('UPDATE seller_profiles SET status = $2 WHERE id = $1', [id, status]);
    await recordAudit(run, {
      actorId: adminId,
      action: status === 'suspended' ? 'store.suspend' : 'store.reactivate',
      targetType: 'store',
      targetId: id,
      details: reason ? { reason } : {},
    });

    return { storeId: id, status };
  });
}
