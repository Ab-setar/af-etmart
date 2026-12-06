import { withTransaction, type Run } from '../../db/transaction.ts';
import { conflictError, notFoundError } from '../../lib/errors.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { CreateAddressInput, UpdateAddressInput } from './schemas.ts';

const MAX_ADDRESSES = 10;

type AddressRow = {
  id: string;
  recipient_name: string;
  phone: string;
  city: string;
  subcity: string | null;
  woreda: string | null;
  house_number: string | null;
  landmark: string;
  is_default: boolean;
};

const COLUMNS =
  'id, recipient_name, phone, city, subcity, woreda, house_number, landmark, is_default';

const toAddress = (row: AddressRow) => ({
  id: row.id,
  recipientName: row.recipient_name,
  phone: row.phone,
  city: row.city,
  subcity: row.subcity,
  woreda: row.woreda,
  houseNumber: row.house_number,
  landmark: row.landmark,
  isDefault: row.is_default,
});

// Locking the user row makes one person's address changes take turns.
const lockUser = (run: Run, userId: string) =>
  run('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

const clearDefault = (run: Run, userId: string, exceptId: string | null) =>
  run(
    'UPDATE addresses SET is_default = false WHERE user_id = $1 AND is_default AND id IS DISTINCT FROM $2',
    [userId, exceptId],
  );

export async function list(deps: AuthDependencies, userId: string) {
  const { rows } = await deps.db.query<AddressRow>(
    `SELECT ${COLUMNS} FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id`,
    [userId],
  );
  return rows.map(toAddress);
}

export async function create(deps: AuthDependencies, userId: string, input: CreateAddressInput) {
  return withTransaction(deps.db, async (run) => {
    await lockUser(run, userId);

    const { rows: counts } = await run<{ total: number }>(
      'SELECT count(*)::int AS total FROM addresses WHERE user_id = $1',
      [userId],
    );
    const total = counts[0]?.total ?? 0;
    if (total >= MAX_ADDRESSES) {
      throw conflictError(`You can save at most ${MAX_ADDRESSES} addresses`, 'ADDRESS_LIMIT');
    }

    // The first address is always the default.
    const isDefault = total === 0 || input.isDefault === true;
    if (isDefault) await clearDefault(run, userId, null);

    const { rows } = await run<AddressRow>(
      `INSERT INTO addresses (user_id, recipient_name, phone, city, subcity, woreda,
         house_number, landmark, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
      [
        userId,
        input.recipientName,
        input.phone,
        input.city,
        input.subcity ?? null,
        input.woreda ?? null,
        input.houseNumber ?? null,
        input.landmark,
        isDefault,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toAddress(row);
  });
}

export async function update(
  deps: AuthDependencies,
  userId: string,
  id: string,
  input: UpdateAddressInput,
) {
  return withTransaction(deps.db, async (run) => {
    await lockUser(run, userId);

    // The address is found by ID and owner together: other users' addresses look missing.
    const found = await run<AddressRow>(
      `SELECT ${COLUMNS} FROM addresses WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    const current = found.rows[0];
    if (!current) throw notFoundError('Address not found');

    if (input.isDefault) await clearDefault(run, userId, id);

    // A missing field stays as it is; null clears an optional field.
    const pick = <T>(value: T | undefined, existing: T): T =>
      value === undefined ? existing : value;

    const { rows } = await run<AddressRow>(
      `UPDATE addresses
       SET recipient_name = $3, phone = $4, city = $5, subcity = $6, woreda = $7,
           house_number = $8, landmark = $9, is_default = $10
       WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      [
        id,
        userId,
        pick(input.recipientName, current.recipient_name),
        pick(input.phone, current.phone),
        pick(input.city, current.city),
        pick(input.subcity, current.subcity),
        pick(input.woreda, current.woreda),
        pick(input.houseNumber, current.house_number),
        pick(input.landmark, current.landmark),
        input.isDefault === true || current.is_default,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Update returned no row');
    return toAddress(row);
  });
}

export async function remove(deps: AuthDependencies, userId: string, id: string) {
  return withTransaction(deps.db, async (run) => {
    await lockUser(run, userId);

    const { rows } = await run<{ is_default: boolean }>(
      'DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_default',
      [id, userId],
    );
    const removed = rows[0];
    if (!removed) throw notFoundError('Address not found');

    // If the default was deleted, the newest remaining address takes its place.
    if (removed.is_default) {
      await run(
        `UPDATE addresses SET is_default = true
         WHERE id = (SELECT id FROM addresses WHERE user_id = $1 ORDER BY id DESC LIMIT 1)`,
        [userId],
      );
    }
    return { deleted: true };
  });
}
