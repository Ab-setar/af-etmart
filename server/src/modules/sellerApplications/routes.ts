import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import { idParam } from '../../lib/schemas.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createSellerApplicationsController } from './controller.ts';
import { applyBody, approveBody, listQuery, rejectBody } from './schemas.ts';

// Customers: apply and see their own applications.
export function createSellerApplicationsRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createSellerApplicationsController(deps);

  router.use(authenticate(deps.token.secret, deps.db));
  router.post('/', requireRole('customer'), validate({ body: applyBody }), controller.apply);
  router.get('/mine', controller.listMine);

  return router;
}

// Admins: review applications.
export function createAdminSellerApplicationsRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createSellerApplicationsController(deps);

  router.use(authenticate(deps.token.secret, deps.db), requireRole('admin'));
  router.get('/', validate({ query: listQuery }), controller.listForAdmin);
  router.post(
    '/:id/approve',
    validate({ params: idParam, body: approveBody }),
    controller.approve,
  );
  router.post('/:id/reject', validate({ params: idParam, body: rejectBody }), controller.reject);

  return router;
}
