import { Router } from 'express';
import { authenticate } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createCartController } from './controller.ts';
import { addItemBody, productParam, setQuantityBody } from './schemas.ts';

// Any logged-in user has their own cart.
export function createCartRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createCartController(deps);

  router.use(authenticate(deps.token.secret, deps.db));
  router.get('/', controller.view);
  router.delete('/', controller.clear);
  router.post('/items', validate({ body: addItemBody }), controller.addItem);
  router.patch(
    '/items/:productId',
    validate({ params: productParam, body: setQuantityBody }),
    controller.setQuantity,
  );
  router.delete('/items/:productId', validate({ params: productParam }), controller.removeItem);

  return router;
}
