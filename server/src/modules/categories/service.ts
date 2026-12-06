import { withTransaction } from '../../db/transaction.ts';
import { recordAudit } from '../../lib/audit.ts';
import { conflictError, notFoundError, validationError } from '../../lib/errors.ts';
import { hasPgCode } from '../../lib/pgErrors.ts';
import { slugify } from '../../lib/slug.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { CreateCategoryInput, UpdateCategoryInput } from './schemas.ts';

type CategoryRow = { id: string; name: string; slug: string; is_active: boolean };

const COLUMNS = 'id, name, slug, is_active';

const toCategory = (row: CategoryRow) => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  isActive: row.is_active,
});

const exists = () =>
  conflictError('A category with this name or slug already exists', 'CATEGORY_EXISTS');

export async function listActive(deps: AuthDependencies) {
  const { rows } = await deps.db.query<CategoryRow>(
    `SELECT ${COLUMNS} FROM categories WHERE is_active ORDER BY name, id`,
  );
  return rows.map(toCategory);
}

export async function listAll(deps: AuthDependencies) {
  const { rows } = await deps.db.query<CategoryRow>(
    `SELECT ${COLUMNS} FROM categories ORDER BY name, id`,
  );
  return rows.map(toCategory);
}

export async function create(deps: AuthDependencies, adminId: string, input: CreateCategoryInput) {
  const slug = input.slug ?? slugify(input.name);
  if (!slug) {
    throw validationError([
      { field: 'body.slug', message: 'Provide a slug for names without Latin letters' },
    ]);
  }

  try {
    return await withTransaction(deps.db, async (run) => {
      const { rows } = await run<CategoryRow>(
        `INSERT INTO categories (name, slug) VALUES ($1, $2) RETURNING ${COLUMNS}`,
        [input.name, slug],
      );
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');

      await recordAudit(run, {
        actorId: adminId,
        action: 'category.create',
        targetType: 'category',
        targetId: row.id,
        details: { name: input.name },
      });
      return toCategory(row);
    });
  } catch (error) {
    if (hasPgCode(error, '23505')) throw exists();
    throw error;
  }
}

// The slug never changes, so links stay stable.
export async function update(
  deps: AuthDependencies,
  adminId: string,
  id: string,
  input: UpdateCategoryInput,
) {
  try {
    return await withTransaction(deps.db, async (run) => {
      const { rows } = await run<CategoryRow>(
        `UPDATE categories SET name = COALESCE($2, name), is_active = COALESCE($3, is_active)
         WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, input.name ?? null, input.isActive ?? null],
      );
      const row = rows[0];
      if (!row) throw notFoundError('Category not found');

      await recordAudit(run, {
        actorId: adminId,
        action: 'category.update',
        targetType: 'category',
        targetId: id,
        details: input,
      });
      return toCategory(row);
    });
  } catch (error) {
    if (hasPgCode(error, '23505')) throw exists();
    throw error;
  }
}
