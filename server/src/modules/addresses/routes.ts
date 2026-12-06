import { Router } from 'express';
import { idParam } from '../../lib/schemas.ts';
import { authenticate } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createAddressesController } from './controller.ts';
import { createAddressBody, updateAddressBody } from './schemas.ts';

// Any logged-in user manages their own addresses.
export function createAddressesRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createAddressesController(deps);

  router.use(authenticate(deps.token.secret, deps.db));
  router.get('/', controller.list);
  router.post('/', validate({ body: createAddressBody }), controller.create);
  router.patch('/:id', validate({ params: idParam, body: updateAddressBody }), controller.update);
  router.delete('/:id', validate({ params: idParam }), controller.remove);

  return router;
}
