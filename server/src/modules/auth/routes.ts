import { Router } from 'express';
import { authenticate } from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import { createAuthController } from './controller.ts';
import { loginBody, refreshBody, registerBody } from './schemas.ts';
import type { AuthDependencies } from './service.ts';

export function createAuthRouter(deps: AuthDependencies) {
  const router = Router();
  const controller = createAuthController(deps);

  // Responses contain tokens, so they must never be cached.
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', validate({ body: registerBody }), controller.register);
  router.post('/login', validate({ body: loginBody }), controller.login);
  router.post('/refresh', validate({ body: refreshBody }), controller.refresh);
  router.post('/logout', validate({ body: refreshBody }), controller.logout);
  router.get('/me', authenticate(deps.token.secret, deps.db), controller.me);

  return router;
}
