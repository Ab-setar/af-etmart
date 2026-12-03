import { Router } from 'express';
import { authenticate } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { AuthDependencies } from '../auth/service.ts';
import { createUsersController } from './controller.ts';
import { updateProfileBody } from './schemas.ts';

export function createUsersRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createUsersController(deps);

  router.use(authenticate(deps.token.secret, deps.db));
  router.patch('/me', validate({ body: updateProfileBody }), controller.updateMe);

  return router;
}
