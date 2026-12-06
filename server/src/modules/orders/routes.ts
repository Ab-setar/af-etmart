import { Router } from 'express';
import { idParam } from '../../lib/schemas.ts';
import { authenticate } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createOrdersController } from './controller.ts';
import { checkoutBody, listQuery } from './schemas.ts';

// Any logged-in user places and sees their own orders.
export function createOrdersRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createOrdersController(deps);

  router.use(authenticate(deps.token.secret, deps.db));
  router.post('/', validate({ body: checkoutBody }), controller.checkout);
  router.get('/', validate({ query: listQuery }), controller.list);
  router.get('/:id', validate({ params: idParam }), controller.get);

  return router;
}
