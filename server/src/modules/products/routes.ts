import { Router } from 'express';
import { idParam } from '../../lib/schemas.ts';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createProductsController } from './controller.ts';
import {
  createProductBody,
  imageBody,
  imageParams,
  publicListQuery,
  reactivateProductBody,
  reorderBody,
  sellerListQuery,
  suspendProductBody,
  updateProductBody,
} from './schemas.ts';

// Public: browse and search the catalog.
export function createProductsRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createProductsController(deps);

  router.get('/', validate({ query: publicListQuery }), controller.listPublic);
  router.get('/:id', validate({ params: idParam }), controller.getPublic);

  return router;
}

// Sellers: manage products in their own store only.
export function createSellerProductsRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createProductsController(deps);

  router.use(authenticate(deps.token.secret, deps.db), requireRole('seller'));
  router.get('/', validate({ query: sellerListQuery }), controller.listOwn);
  router.post('/', validate({ body: createProductBody }), controller.create);
  router.get('/:id', validate({ params: idParam }), controller.getOwn);
  router.patch('/:id', validate({ params: idParam, body: updateProductBody }), controller.update);
  router.post('/:id/images', validate({ params: idParam, body: imageBody }), controller.addImage);
  router.put(
    '/:id/images/order',
    validate({ params: idParam, body: reorderBody }),
    controller.reorderImages,
  );
  router.delete('/:id/images/:imageId', validate({ params: imageParams }), controller.deleteImage);

  return router;
}

// Admins: suspend and reactivate products.
export function createAdminProductsRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createProductsController(deps);

  router.use(authenticate(deps.token.secret, deps.db), requireRole('admin'));
  router.post(
    '/:id/suspend',
    validate({ params: idParam, body: suspendProductBody }),
    controller.suspend,
  );
  router.post(
    '/:id/reactivate',
    validate({ params: idParam, body: reactivateProductBody }),
    controller.reactivate,
  );

  return router;
}
