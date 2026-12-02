import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
const phone = z.string().regex(/^\+251[0-9]{9}$/, 'must look like +251900000000');

export const createAddressBody = z.strictObject({
  recipientName: text(120),
  phone,
  city: text(100),
  subcity: text(100).nullable().optional(),
  woreda: text(100).nullable().optional(),
  houseNumber: text(50).nullable().optional(),
  landmark: text(300),
  isDefault: z.boolean().optional(),
});

// An address stops being the default only when another one becomes the default.
export const updateAddressBody = z
  .strictObject({
    recipientName: text(120).optional(),
    phone: phone.optional(),
    city: text(100).optional(),
    subcity: text(100).nullable().optional(),
    woreda: text(100).nullable().optional(),
    houseNumber: text(50).nullable().optional(),
    landmark: text(300).optional(),
    isDefault: z.literal(true).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field' });

export type CreateAddressInput = z.infer<typeof createAddressBody>;
export type UpdateAddressInput = z.infer<typeof updateAddressBody>;
