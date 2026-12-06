import type { Request } from 'express';
import { unauthorizedError } from '../lib/errors.ts';

// Use only on routes that run after authenticate.
export function currentUser(req: Request) {
  if (!req.auth) throw unauthorizedError();
  return req.auth;
}
