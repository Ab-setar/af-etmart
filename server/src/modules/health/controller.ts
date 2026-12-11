import type { RequestHandler } from 'express';
import { checkDatabase, type Queryable } from '../../db/pool.ts';
import { AppError } from '../../lib/errors.ts';
import type { Logger } from '../../lib/logger.ts';

export interface HealthDependencies {
  pool: Queryable;
  logger: Logger;
}

// The database is asked at most once every 5 seconds, however many requests arrive,
// so this public endpoint cannot be used to flood the database.
const CACHE_MS = 5000;

type Probe = { at: number; failure?: string };

export function createHealthController({ pool, logger }: HealthDependencies): RequestHandler {
  let latest: Probe | undefined;
  let pending: Promise<Probe> | undefined;

  const probe = async (): Promise<Probe> => {
    try {
      await checkDatabase(pool);
      return { at: Date.now() };
    } catch (error) {
      return { at: Date.now(), failure: error instanceof Error ? error.message : String(error) };
    }
  };

  const current = async (): Promise<Probe> => {
    if (latest && Date.now() - latest.at <= CACHE_MS) return latest;
    pending ??= probe().finally(() => {
      pending = undefined;
    });
    latest = await pending;
    return latest;
  };

  return async function getHealth(req, res) {
    const result = await current();
    if (result.failure !== undefined) {
      logger.error(`[${req.id}] Database health check failed: ${result.failure}`);
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
    }

    res.json({ data: { status: 'ok', database: 'up' } });
  };
}
