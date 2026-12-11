import express from 'express';
import helmet from 'helmet';
import { loadSecurity } from './config/security.ts';
import { cors } from './middleware/cors.ts';
import { rateLimit } from './middleware/rateLimit.ts';
import type { Queryable } from './db/pool.ts';
import type { Logger } from './lib/logger.ts';
import { createErrorHandler } from './middleware/errorHandler.ts';
import { routeNotFound } from './middleware/notFound.ts';
import { requestId } from './middleware/requestId.ts';
import { createAddressesRouter } from './modules/addresses/routes.ts';
import { createAuthRouter } from './modules/auth/routes.ts';
import type { AuthDependencies } from './modules/auth/service.ts';
import { createCartRouter } from './modules/cart/routes.ts';
import { createAdminCategoriesRouter, createCategoriesRouter } from './modules/categories/routes.ts';
import { createHealthRouter } from './modules/health/routes.ts';
import {
  createAdminProductsRouter,
  createProductsRouter,
  createSellerProductsRouter,
} from './modules/products/routes.ts';
import {
  createAdminSellerApplicationsRouter,
  createSellerApplicationsRouter,
} from './modules/sellerApplications/routes.ts';
import {
  createAdminStoresRouter,
  createSellerStoreRouter,
  createStoresRouter,
} from './modules/stores/routes.ts';
import { createFulfilmentRouter } from './modules/fulfilment/routes.ts';
import { createOrdersRouter } from './modules/orders/routes.ts';
import { createUsersRouter } from './modules/users/routes.ts';

export interface AppDependencies {
  pool: Queryable;
  logger?: Logger;
  auth?: AuthDependencies;
}

export function createApp({ pool, logger = console, auth }: AppDependencies) {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());

  const security = loadSecurity();
  app.set('trust proxy', security.trustProxy ? 1 : false);
  app.use(cors(security.corsOrigins));
  if (security.rateLimits) {
    const general = rateLimit(security.rateLimits.general);
    // Health checks from the hosting platform are never limited.
    app.use('/api/v1', (req, res, next) =>
      (req.path === '/health' || req.path === '/health/') ? next() : general(req, res, next),
    );
    app.use(
      ['/api/v1/auth/login', '/api/v1/auth/register'],
      rateLimit(security.rateLimits.credentials),
    );
    app.use('/api/v1/auth/refresh', rateLimit(security.rateLimits.refresh));
  }
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/health', createHealthRouter({ pool, logger }));
  if (auth) {
    app.use('/api/v1/auth', createAuthRouter(auth));
    app.use('/api/v1/users', createUsersRouter(auth));
    app.use('/api/v1/addresses', createAddressesRouter(auth));
    app.use('/api/v1/cart', createCartRouter(auth));
    app.use('/api/v1/orders', createOrdersRouter(auth));
    app.use('/api/v1', createFulfilmentRouter(auth));
    app.use('/api/v1/seller-applications', createSellerApplicationsRouter(auth));
    app.use('/api/v1/admin/seller-applications', createAdminSellerApplicationsRouter(auth));
    app.use('/api/v1/stores', createStoresRouter(auth));
    app.use('/api/v1/seller/store', createSellerStoreRouter(auth));
    app.use('/api/v1/admin/stores', createAdminStoresRouter(auth));
    app.use('/api/v1/categories', createCategoriesRouter(auth));
    app.use('/api/v1/admin/categories', createAdminCategoriesRouter(auth));
    app.use('/api/v1/products', createProductsRouter(auth));
    app.use('/api/v1/seller/products', createSellerProductsRouter(auth));
    app.use('/api/v1/admin/products', createAdminProductsRouter(auth));
  }

  // These two must stay last.
  app.use(routeNotFound);
  app.use(createErrorHandler(logger));

  return app;
}
