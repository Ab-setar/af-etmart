import { Router } from 'express';
import { idParam } from '../../lib/schemas.ts';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createCategoriesController } from './controller.ts';
import { createCategoryBody, updateCategoryBody } from './schemas.ts';

// Public: active categories.
export function createCategoriesRouter(deps: AuthDependencies) {
  const router = Router();
  router.get('/', createCategoriesController(deps).listActive);
  return router;
}

// Admins: manage categories.
export function createAdminCategoriesRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createCategoriesController(deps);

  router.use(authenticate(deps.token.secret, deps.db), requireRole('admin'));
  router.get('/', controller.listAll);
  router.post('/', validate({ body: createCategoryBody }), controller.create);
  router.patch('/:id', validate({ params: idParam, body: updateCategoryBody }), controller.update);

  return router;
}
