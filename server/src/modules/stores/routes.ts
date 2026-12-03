import { Router } from 'express';
import { idParam } from '../../lib/schemas.ts';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createStoresController } from './controller.ts';
import {
  adminListQuery,
  publicListQuery,
  reactivateBody,
  slugParam,
  suspendBody,
  updateStoreBody,
} from './schemas.ts';

// Public: anyone can browse active stores.
export function createStoresRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createStoresController(deps);

  router.get('/', validate({ query: publicListQuery }), controller.listPublic);
  router.get('/:slug', validate({ params: slugParam }), controller.getPublic);

  return router;
}

// Sellers: their own store only.
export function createSellerStoreRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createStoresController(deps);

  router.use(authenticate(deps.token.secret, deps.db), requireRole('seller'));
  router.get('/', controller.getOwn);
  router.patch('/', validate({ body: updateStoreBody }), controller.updateOwn);

  return router;
}

// Admins: list stores, suspend and reactivate.
export function createAdminStoresRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createStoresController(deps);

  router.use(authenticate(deps.token.secret, deps.db), requireRole('admin'));
  router.get('/', validate({ query: adminListQuery }), controller.listForAdmin);
  router.post(
    '/:id/suspend',
    validate({ params: idParam, body: suspendBody }),
    controller.suspend,
  );
  router.post(
    '/:id/reactivate',
    validate({ params: idParam, body: reactivateBody }),
    controller.reactivate,
  );

  return router;
}
