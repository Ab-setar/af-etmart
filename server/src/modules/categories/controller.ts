import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import { validatedId } from '../../middleware/validated.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { CreateCategoryInput, UpdateCategoryInput } from './schemas.ts';
import * as service from './service.ts';

export function createCategoriesController(deps: AuthDependencies) {
  const listActive: RequestHandler = async (_req, res) => {
    res.json({ data: { categories: await service.listActive(deps) } });
  };

  const listAll: RequestHandler = async (_req, res) => {
    res.json({ data: { categories: await service.listAll(deps) } });
  };

  const create: RequestHandler = async (req, res) => {
    const category = await service.create(
      deps,
      currentUser(req).userId,
      req.validated?.body as CreateCategoryInput,
    );
    res.status(201).json({ data: { category } });
  };

  const update: RequestHandler = async (req, res) => {
    const category = await service.update(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as UpdateCategoryInput,
    );
    res.json({ data: { category } });
  };

  return { listActive, listAll, create, update };
}
