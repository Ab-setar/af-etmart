import type { RequestHandler } from 'express';
import { checkDatabase, type Queryable } from '../../db/pool.ts';
import { AppError } from '../../lib/errors.ts';
import type { Logger } from '../../lib/logger.ts';

export interface HealthDependencies {
  pool: Queryable;
  logger: Logger;
}

export function createHealthController({ pool, logger }: HealthDependencies): RequestHandler {
  return async function getHealth(req, res) {
    try {
      await checkDatabase(pool);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error(`[${req.id}] Database health check failed: ${reason}`);
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
    }

    res.json({ data: { status: 'ok', database: 'up' } });
  };
}
