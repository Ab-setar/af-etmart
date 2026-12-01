import type { RequestHandler } from 'express';
import { notFoundError } from '../lib/errors.ts';

export const routeNotFound: RequestHandler = (req, res, next) => {
  next(notFoundError(`Route not found: ${req.method} ${req.path}`));
};
