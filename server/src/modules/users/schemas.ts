import { z } from 'zod';

export const updateProfileBody = z
  .strictObject({
    fullName: z.string().trim().min(1).max(120).optional(),
    phone: z
      .string()
      .regex(/^\+251[0-9]{9}$/, 'must look like +251900000000')
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field' });

export type UpdateProfileInput = z.infer<typeof updateProfileBody>;
