import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { UpdateProfileInput } from './schemas.ts';
import * as service from './service.ts';

export function createUsersController(deps: AuthDependencies) {
  const updateMe: RequestHandler = async (req, res) => {
    const { userId } = currentUser(req);
    const user = await service.updateProfile(deps, userId, req.validated?.body as UpdateProfileInput);
    res.json({ data: { user } });
  };

  return { updateMe };
}
