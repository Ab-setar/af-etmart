import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import { validatedId } from '../../middleware/validated.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { AdminListQuery, PublicListQuery, UpdateStoreInput } from './schemas.ts';
import * as service from './service.ts';

export function createStoresController(deps: AuthDependencies) {
  const listPublic: RequestHandler = async (req, res) => {
    const query = req.validated?.query as PublicListQuery;
    res.json({
      data: { stores: await service.listPublic(deps, query) },
      meta: { page: query.page, limit: query.limit },
    });
  };

  const getPublic: RequestHandler = async (req, res) => {
    const { slug } = req.validated?.params as { slug: string };
    res.json({ data: { store: await service.getPublic(deps, slug) } });
  };

  const getOwn: RequestHandler = async (req, res) => {
    res.json({ data: { store: await service.getOwn(deps, currentUser(req).userId) } });
  };

  const updateOwn: RequestHandler = async (req, res) => {
    const store = await service.updateOwn(
      deps,
      currentUser(req).userId,
      req.validated?.body as UpdateStoreInput,
    );
    res.json({ data: { store } });
  };

  const listForAdmin: RequestHandler = async (req, res) => {
    const query = req.validated?.query as AdminListQuery;
    res.json({
      data: { stores: await service.listForAdmin(deps, query) },
      meta: { page: query.page, limit: query.limit },
    });
  };

  const suspend: RequestHandler = async (req, res) => {
    const { reason } = req.validated?.body as { reason: string };
    const result = await service.setStatus(
      deps,
      currentUser(req).userId,
      validatedId(req),
      'suspended',
      reason,
    );
    res.json({ data: result });
  };

  const reactivate: RequestHandler = async (req, res) => {
    const result = await service.setStatus(
      deps,
      currentUser(req).userId,
      validatedId(req),
      'active',
    );
    res.json({ data: result });
  };

  return { listPublic, getPublic, getOwn, updateOwn, listForAdmin, suspend, reactivate };
}
