import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);

export const applyBody = z.strictObject({
  businessName: text(200),
  legalName: text(200),
  businessPhone: z.string().regex(/^\+251[0-9]{9}$/, 'must look like +251900000000'),
  businessEmail: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  physicalAddress: text(300),
  tinNumber: text(50),
  licenseNumber: text(50),
});

export const listQuery = z.strictObject({
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const approveBody = z.strictObject({ storeName: text(120).optional() });
export const rejectBody = z.strictObject({ reason: text(500) });

export type ApplyInput = z.infer<typeof applyBody>;
export type ListQuery = z.infer<typeof listQuery>;
