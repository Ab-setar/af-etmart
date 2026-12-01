import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { validationError } from '../lib/errors.ts';

const PARTS = ['params', 'query', 'body'] as const;

type Part = (typeof PARTS)[number];

export function validate(schemas: Partial<Record<Part, ZodType>>): RequestHandler {
  return function validateRequest(req, res, next) {
    const validated: Partial<Record<Part, unknown>> = {};
    const details: { field: string; message: string }[] = [];

    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part] ?? {});

      if (result.success) {
        validated[part] = result.data;
      } else {
        details.push(
          ...result.error.issues.map((issue) => ({
            field: [part, ...issue.path].join('.'),
            message: issue.message,
          })),
        );
      }
    }

    if (details.length > 0) {
      next(validationError(details));
      return;
    }

    // Controllers read only from req.validated.
    // (req.query is read-only in Express 5.)
    req.validated = validated;
    next();
  };
}
