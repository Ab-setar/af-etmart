import { validationError } from '../lib/errors.js';

const PARTS = ['params', 'query', 'body'];

export function validate(schemas) {
  return function validateRequest(req, res, next) {
    const validated = {};
    const details = [];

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

    if (details.length > 0) return next(validationError(details));

    // Controllers read only from req.validated.
    // (req.query is read-only in Express 5.)
    req.validated = validated;
    return next();
  };
}
