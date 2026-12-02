import { z } from 'zod';

// IDs stay strings: PostgreSQL BIGINT can exceed JavaScript's safe integer range.
export const idParam = z.strictObject({ id: z.string().regex(/^[1-9][0-9]{0,17}$/) });
