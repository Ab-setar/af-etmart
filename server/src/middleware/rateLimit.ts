import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.ts';

export type RateLimit = { windowMs: number; max: number };

// Fixed-window counter per client IP, kept in memory (one server process).
export function rateLimit({ windowMs, max }: RateLimit, now: () => number = Date.now): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req, res, next) => {
    const time = now();
    const key = req.ip ?? 'unknown';

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= time) {
      entry = { count: 0, resetAt: time + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    // Drop expired entries now and then so memory stays small.
    if (hits.size > 10_000) {
      for (const [id, value] of hits) if (value.resetAt <= time) hits.delete(id);
    }

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - time) / 1000))));
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    }
    next();
  };
}
