import { z } from 'zod';

// Prices, totals, payment method and statuses are deliberately not accepted here.
export const checkoutBody = z.strictObject({
  addressId: z.string().regex(/^[1-9][0-9]{0,17}$/),
  idempotencyKey: z.uuid(),
  expectedTotalSantim: z.number().int().min(1).optional(),
});

export const listQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type CheckoutInput = z.infer<typeof checkoutBody>;
export type ListQuery = z.infer<typeof listQuery>;
