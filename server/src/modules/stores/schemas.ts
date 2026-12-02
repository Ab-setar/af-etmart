import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const phone = z.string().regex(/^\+251[0-9]{9}$/, 'must look like +251900000000');
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const paging = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const slugParam = z.strictObject({
  slug: z.string().max(140).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
});

export const publicListQuery = z.strictObject(paging);
export const adminListQuery = z.strictObject({
  status: z.enum(['active', 'suspended']).optional(),
  ...paging,
});

// Slug, status, owner and legal details are deliberately not editable here.
export const updateStoreBody = z
  .strictObject({
    storeName: text(120).optional(),
    description: text(2000).nullable().optional(),
    publicPhone: phone.optional(),
    publicEmail: email.nullable().optional(),
    physicalAddress: text(300).optional(),
    deliveryFeeSantim: z.number().int().min(0).max(10_000_000_000).optional(),
    deliveryNote: text(500).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field' });

export const suspendBody = z.strictObject({ reason: text(500) });
export const reactivateBody = z.strictObject({});

export type PublicListQuery = z.infer<typeof publicListQuery>;
export type AdminListQuery = z.infer<typeof adminListQuery>;
export type UpdateStoreInput = z.infer<typeof updateStoreBody>;
