import { checkDatabase } from '../../db/pool.js';
import { AppError } from '../../lib/errors.js';

export function createHealthController({ pool, logger }) {
  return async function getHealth(req, res) {
    try {
      await checkDatabase(pool);
    } catch (error) {
      logger.error(`[${req.id}] Database health check failed: ${error.message}`);
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable');
    }

    res.json({ data: { status: 'ok', database: 'up' } });
  };
}
