import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import { validatedId } from '../../middleware/validated.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { CreateAddressInput, UpdateAddressInput } from './schemas.ts';
import * as service from './service.ts';

export function createAddressesController(deps: AuthDependencies) {
  const list: RequestHandler = async (req, res) => {
    res.json({ data: { addresses: await service.list(deps, currentUser(req).userId) } });
  };

  const create: RequestHandler = async (req, res) => {
    const address = await service.create(
      deps,
      currentUser(req).userId,
      req.validated?.body as CreateAddressInput,
    );
    res.status(201).json({ data: { address } });
  };

  const update: RequestHandler = async (req, res) => {
    const address = await service.update(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as UpdateAddressInput,
    );
    res.json({ data: { address } });
  };

  const remove: RequestHandler = async (req, res) => {
    res.json({ data: await service.remove(deps, currentUser(req).userId, validatedId(req)) });
  };

  return { list, create, update, remove };
}
