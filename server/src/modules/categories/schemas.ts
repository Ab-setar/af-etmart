import { z } from 'zod';

export const createCategoryBody = z.strictObject({
  name: z.string().trim().min(1).max(80),
  slug: z
    .string()
    .max(100)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .optional(),
});

export const updateCategoryBody = z
  .strictObject({
    name: z.string().trim().min(1).max(80).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: 'Provide at least one field' });

export type CreateCategoryInput = z.infer<typeof createCategoryBody>;
export type UpdateCategoryInput = z.infer<typeof updateCategoryBody>;
