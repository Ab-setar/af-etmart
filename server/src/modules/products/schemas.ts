import { z } from 'zod';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const idString = z.string().regex(/^[1-9][0-9]{0,17}$/);
const price = z.number().int().min(1).max(10_000_000_000);
const stock = z.number().int().min(0).max(1_000_000);
const paging = (maxLimit: number) => ({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(maxLimit).default(20),
});
const notEmpty = (value: object) => Object.keys(value).length > 0;

export const createProductBody = z.strictObject({
  categoryId: idString,
  name: text(2, 200),
  description: text(1, 5000),
  priceSantim: price,
  stockQuantity: stock.default(0),
  status: z.enum(['draft', 'active']).default('draft'),
});

// Sellers cannot set "suspended": only admins moderate products.
export const updateProductBody = z
  .strictObject({
    categoryId: idString.optional(),
    name: text(2, 200).optional(),
    description: text(1, 5000).optional(),
    priceSantim: price.optional(),
    stockQuantity: stock.optional(),
    status: z.enum(['draft', 'active', 'archived']).optional(),
  })
  .refine(notEmpty, { error: 'Provide at least one field' });

export const sellerListQuery = z.strictObject({
  status: z.enum(['draft', 'active', 'suspended', 'archived']).optional(),
  ...paging(100),
});

export const publicListQuery = z
  .strictObject({
    q: text(2, 100).optional(),
    categoryId: idString.optional(),
    storeSlug: z
      .string()
      .max(140)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .optional(),
    minPrice: z.coerce.number().int().min(0).max(10_000_000_000).optional(),
    maxPrice: z.coerce.number().int().min(0).max(10_000_000_000).optional(),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
    ...paging(50),
  })
  .refine((value) => (value.minPrice ?? 0) <= (value.maxPrice ?? Infinity), {
    error: 'minPrice must not be greater than maxPrice',
  });

// Only a storage key is kept. It must be a plain relative path.
export const imageBody = z.strictObject({
  storageKey: z
    .string()
    .max(500)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
    .refine((key) => !key.includes('..'), { error: 'must not contain ".."' }),
  altText: text(1, 200).nullable().optional(),
});

export const reorderBody = z.strictObject({ imageIds: z.array(idString).min(1).max(8) });
export const imageParams = z.strictObject({ id: idString, imageId: idString });
export const suspendProductBody = z.strictObject({ reason: text(1, 500) });
export const reactivateProductBody = z.strictObject({});

export type CreateProductInput = z.infer<typeof createProductBody>;
export type UpdateProductInput = z.infer<typeof updateProductBody>;
export type SellerListQuery = z.infer<typeof sellerListQuery>;
export type PublicListQuery = z.infer<typeof publicListQuery>;
export type ImageInput = z.infer<typeof imageBody>;
