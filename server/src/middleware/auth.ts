import type { RequestHandler } from 'express';
import type { Pool } from 'pg';
import { forbiddenError, unauthorizedError } from '../lib/errors.ts';
import { verifyAccessToken, type Role } from '../lib/tokens.ts';

// Reads "Authorization: Bearer <token>" and sets req.auth.
// With a database, the stored role and status win over what the token says,
// so a suspension or a role change applies to existing tokens immediately.
export function authenticate(secret: string, db?: Pick<Pool, 'query'>): RequestHandler {
  return async (req, _res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) throw unauthorizedError();

    let claims;
    try {
      claims = await verifyAccessToken(token, secret);
    } catch {
      throw unauthorizedError('Invalid or expired token');
    }

    if (db) {
      const { rows } = await db.query<{ role: Role; status: string }>(
        'SELECT role, status FROM users WHERE id = $1',
        [claims.userId],
      );
      const user = rows[0];
      if (!user || user.status !== 'active') throw unauthorizedError('Invalid or expired token');
      req.auth = { ...claims, role: user.role };
    } else {
      req.auth = claims;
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
