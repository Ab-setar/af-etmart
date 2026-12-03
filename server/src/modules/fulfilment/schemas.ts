import { z } from 'zod';

const reason = z.string().trim().min(1).max(500);
const statuses = [
  'pending',
  'confirmed',
  'dispatched',
  'delivery_failed',
  'delivered',
  'rejected',
  'cancelled',
] as const;

const paging = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};

export const sellerStatusBody = z.strictObject({
  status: z.enum(['confirmed', 'rejected', 'dispatched', 'delivered', 'delivery_failed', 'cancelled']),
  reason: reason.optional(),
});
export const customerCancelBody = z.strictObject({ reason: reason.optional() });
export const reasonBody = z.strictObject({ reason });

export const ordersQuery = z.strictObject({ status: z.enum(statuses).optional(), ...paging });
export const usersQuery = z.strictObject({
  role: z.enum(['customer', 'seller', 'admin']).optional(),
  status: z.enum(['active', 'suspended', 'closed']).optional(),
  ...paging,
});

export type SellerStatusBody = z.infer<typeof sellerStatusBody>;
export type CustomerCancelBody = z.infer<typeof customerCancelBody>;
export type ReasonBody = z.infer<typeof reasonBody>;
export type OrdersQuery = z.infer<typeof ordersQuery>;
export type UsersQuery = z.infer<typeof usersQuery>;
