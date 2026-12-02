import type { Request } from 'express';

// The :id route parameter, after validation.
export const validatedId = (req: Request): string => (req.validated?.params as { id: string }).id;
