import { Router } from 'express';
import { idParam } from '../../lib/schemas.ts';
import { authenticate } from '../../middleware/auth.ts';
import { requireRole } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createFulfilmentController } from './controller.ts';
import {
  customerCancelBody,
  ordersQuery,
  reasonBody,
  sellerStatusBody,
  usersQuery,
} from './schemas.ts';

// Mounted at /api/v1. Each route lists its own login and role checks.
export function createFulfilmentRouter(deps: AuthDependencies) {
  const router = Router();
  const c = createFulfilmentController(deps);
  const login = authenticate(deps.token.secret, deps.db);
  const seller = [login, requireRole('seller')];
  const admin = [login, requireRole('admin')];

  router.get('/seller/orders', ...seller, validate({ query: ordersQuery }), c.sellerList);
  router.get('/seller/orders/:id', ...seller, validate({ params: idParam }), c.sellerGet);
  router.patch(
    '/seller/orders/:id/status',
    ...seller,
    validate({ params: idParam, body: sellerStatusBody }),
    c.sellerStatus,
  );

  router.post(
    '/orders/:id/cancel',
    login,
    validate({ params: idParam, body: customerCancelBody }),
    c.customerCancel,
  );

  router.get('/admin/orders', ...admin, validate({ query: ordersQuery }), c.adminList);
  router.get('/admin/orders/:id', ...admin, validate({ params: idParam }), c.adminGet);
  router.post(
    '/admin/orders/:id/cancel',
    ...admin,
    validate({ params: idParam, body: reasonBody }),
    c.adminCancel,
  );

  router.get('/admin/users', ...admin, validate({ query: usersQuery }), c.listUsers);
  router.post(
    '/admin/users/:id/suspend',
    ...admin,
    validate({ params: idParam, body: reasonBody }),
    c.suspendUser,
  );
  router.post('/admin/users/:id/reactivate', ...admin, validate({ params: idParam }), c.reactivateUser);

  return router;
}
