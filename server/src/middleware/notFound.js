import { notFoundError } from '../lib/errors.js';

export function routeNotFound(req, res, next) {
  next(notFoundError(`Route not found: ${req.method} ${req.path}`));
}
