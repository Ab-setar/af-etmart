import { z } from 'zod';

const idString = z.string().regex(/^[1-9][0-9]{0,17}$/);
const quantity = z.number().int().min(1).max(99);

export const addItemBody = z.strictObject({ productId: idString, quantity });
export const setQuantityBody = z.strictObject({ quantity });
export const productParam = z.strictObject({ productId: idString });

export type AddItemInput = z.infer<typeof addItemBody>;
