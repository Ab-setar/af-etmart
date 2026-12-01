import express from 'express';
import helmet from 'helmet';
import type { Queryable } from './db/pool.ts';
import type { Logger } from './lib/logger.ts';
import { createErrorHandler } from './middleware/errorHandler.ts';
import { routeNotFound } from './middleware/notFound.ts';
import { requestId } from './middleware/requestId.ts';
import { createHealthRouter } from './modules/health/routes.ts';

export interface AppDependencies {
  pool: Queryable;
  logger?: Logger;
}

export function createApp({ pool, logger = console }: AppDependencies) {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/health', createHealthRouter({ pool, logger }));

  // These two must stay last.
  app.use(routeNotFound);
  app.use(createErrorHandler(logger));

  return app;
}
