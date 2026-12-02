import type { RequestHandler } from 'express';
import { forbiddenError, unauthorizedError } from '../lib/errors.ts';
import { verifyAccessToken, type Role } from '../lib/tokens.ts';

// Reads "Authorization: Bearer <token>" and sets req.auth.
export function authenticate(secret: string): RequestHandler {
  return async (req, _res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) throw unauthorizedError();

    try {
      req.auth = await verifyAccessToken(token, secret);
    } catch {
      throw unauthorizedError('Invalid or expired token');
    }
    next();
  };
}

// Use after authenticate.
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw unauthorizedError();
    if (!roles.includes(req.auth.role)) throw forbiddenError();
    next();
  };
}
