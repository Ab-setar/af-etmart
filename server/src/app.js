import express from 'express';
import helmet from 'helmet';
import { createErrorHandler } from './middleware/errorHandler.js';
import { routeNotFound } from './middleware/notFound.js';
import { requestId } from './middleware/requestId.js';
import { createHealthRouter } from './modules/health/routes.js';

export function createApp({ pool, logger = console }) {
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
