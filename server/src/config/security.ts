import type { RateLimit } from '../middleware/rateLimit.ts';

export type SecurityConfig = {
  corsOrigins: string[];
  trustProxy: boolean;
  rateLimits: null | { general: RateLimit; credentials: RateLimit; refresh: RateLimit };
};

const MINUTE = 60_000;

function parseOrigins(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      if (item === '*') throw new Error('CORS_ORIGINS must list exact origins, not *');
      try {
        return new URL(item).origin;
      } catch {
        throw new Error('CORS_ORIGINS contains an invalid origin');
      }
    });
}

export function loadSecurity(env: NodeJS.ProcessEnv = process.env): SecurityConfig {
  const corsOrigins = parseOrigins(env.CORS_ORIGINS);
  if (env.NODE_ENV === 'production' && corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must be set in production');
  }
  // The off switch exists for automated tests and is ignored in production.
  const disabled = env.RATE_LIMIT_DISABLED === '1' && env.NODE_ENV !== 'production';
  return {
    corsOrigins,
    trustProxy: env.TRUST_PROXY === '1',
    rateLimits: disabled
      ? null
      : {
          general: { windowMs: MINUTE, max: 300 },
          credentials: { windowMs: 15 * MINUTE, max: 20 },
          refresh: { windowMs: 15 * MINUTE, max: 60 },
        },
  };
}
