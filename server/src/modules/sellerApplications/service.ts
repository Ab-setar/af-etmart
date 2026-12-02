import { withTransaction, type Run } from '../../db/transaction.ts';
import { recordAudit } from '../../lib/audit.ts';
import { conflictError, notFoundError } from '../../lib/errors.ts';
import { hasPgCode } from '../../lib/pgErrors.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { ApplyInput, ListQuery } from './schemas.ts';

type ApplicationRow = {
  id: string;
  user_id: string;
  business_name: string;
  legal_name: string;
  business_phone: string;
  business_email: string;
  physical_address: string;
  tin_number: string;
  license_number: string;
  status: string;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
};

const COLUMNS = `id, user_id, business_name, legal_name, business_phone, business_email,
  physical_address, tin_number, license_number, status, rejection_reason,
  reviewed_by, reviewed_at, created_at`;

const toApplication = (row: ApplicationRow) => ({
  id: row.id,
  userId: row.user_id,
  businessName: row.business_name,
  legalName: row.legal_name,
  businessPhone: row.business_phone,
  businessEmail: row.business_email,
  physicalAddress: row.physical_address,
  tinNumber: row.tin_number,
  licenseNumber: row.license_number,
  status: row.status,
  rejectionReason: row.rejection_reason,
  reviewedAt: row.reviewed_at,
  createdAt: row.created_at,
});

export async function apply(deps: AuthDependencies, userId: string, input: ApplyInput) {
  try {
    const { rows } = await deps.db.query<ApplicationRow>(
      `INSERT INTO seller_applications (user_id, business_name, legal_name, business_phone,
         business_email, physical_address, tin_number, license_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUMNS}`,
      [
        userId,
        input.businessName,
        input.legalName,
        input.businessPhone,
        input.businessEmail,
        input.physicalAddress,
        input.tinNumber,
        input.licenseNumber,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toApplication(row);
  } catch (error) {
    // The database allows one pending or approved application per user.
    if (hasPgCode(error, '23505')) {
      throw conflictError('You already have a pending or approved application', 'APPLICATION_EXISTS');
    }
    throw error;
  }
}

export async function listMine(deps: AuthDependencies, userId: string) {
  const { rows } = await deps.db.query<ApplicationRow>(
    `SELECT ${COLUMNS} FROM seller_applications WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows.map(toApplication);
}

// Oldest first, so admins review in the order people applied.
export async function listForAdmin(deps: AuthDependencies, query: ListQuery) {
  const { rows } = await deps.db.query<ApplicationRow>(
    `SELECT ${COLUMNS} FROM seller_applications WHERE status = $1
     ORDER BY created_at, id LIMIT $2 OFFSET $3`,
    [query.status, query.limit, (query.page - 1) * query.limit],
  );
  return rows.map(toApplication);
}

// Locks the row, so two admins cannot review the same application at once.
async function lockPending(run: Run, id: string): Promise<ApplicationRow> {
  const { rows } = await run<ApplicationRow>(
    `SELECT ${COLUMNS} FROM seller_applications WHERE id = $1 FOR UPDATE`,
    [id],
  );
  const application = rows[0];
  if (!application) throw notFoundError('Application not found');
  if (application.status !== 'pending') {
    throw conflictError('This application was already reviewed', 'ALREADY_REVIEWED');
  }
  return application;
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export async function approve(
  deps: AuthDependencies,
  adminId: string,
  id: string,
  storeName?: string,
) {
  try {
    return await withTransaction(deps.db, async (run) => {
      const application = await lockPending(run, id);
      const name = storeName ?? application.business_name.slice(0, 120).trim();
      // The application id in the slug keeps it unique, even for names without Latin letters.
      const slug = `${slugify(name) || 'store'}-${application.id}`;

      await run(
        `UPDATE seller_applications
         SET status = 'approved', reviewed_by = $2, reviewed_at = now() WHERE id = $1`,
        [id, adminId],
      );
      const { rows } = await run<{ id: string; slug: string }>(
        `INSERT INTO seller_profiles (user_id, application_id, store_name, slug, public_phone,
           public_email, physical_address, legal_name, tin_number, license_number)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, slug`,
        [
          application.user_id,
          application.id,
          name,
          slug,
          application.business_phone,
          application.business_email,
          application.physical_address,
          application.legal_name,
          application.tin_number,
          application.license_number,
        ],
      );
      const store = rows[0];
      if (!store) throw new Error('Store insert returned no row');

      await run("UPDATE users SET role = 'seller' WHERE id = $1 AND role = 'customer'", [
        application.user_id,
      ]);
      await recordAudit(run, {
        actorId: adminId,
        action: 'seller_application.approve',
        targetType: 'seller_application',
        targetId: id,
        details: { storeId: store.id },
      });

      return { applicationId: id, storeId: store.id, storeSlug: store.slug };
    });
  } catch (error) {
    if (hasPgCode(error, '23505')) {
      throw conflictError('That store name is already taken. Choose another name.', 'STORE_NAME_TAKEN');
    }
    throw error;
  }
}

export async function reject(deps: AuthDependencies, adminId: string, id: string, reason: string) {
  return withTransaction(deps.db, async (run) => {
    await lockPending(run, id);

    await run(
      `UPDATE seller_applications
       SET status = 'rejected', rejection_reason = $3, reviewed_by = $2, reviewed_at = now()
       WHERE id = $1`,
      [id, adminId, reason],
    );
    await recordAudit(run, {
      actorId: adminId,
      action: 'seller_application.reject',
      targetType: 'seller_application',
      targetId: id,
      details: { reason },
    });

    return { applicationId: id };
  });
}
