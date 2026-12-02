import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { ApplyInput, ListQuery } from './schemas.ts';
import * as service from './service.ts';

const idOf = (req: Parameters<RequestHandler>[0]) => (req.validated?.params as { id: string }).id;

export function createSellerApplicationsController(deps: AuthDependencies) {
  const apply: RequestHandler = async (req, res) => {
    const { userId } = currentUser(req);
    const application = await service.apply(deps, userId, req.validated?.body as ApplyInput);
    res.status(201).json({ data: { application } });
  };

  const listMine: RequestHandler = async (req, res) => {
    const { userId } = currentUser(req);
    res.json({ data: { applications: await service.listMine(deps, userId) } });
  };

  const listForAdmin: RequestHandler = async (req, res) => {
    const query = req.validated?.query as ListQuery;
    const applications = await service.listForAdmin(deps, query);
    res.json({ data: { applications }, meta: { page: query.page, limit: query.limit } });
  };

  const approve: RequestHandler = async (req, res) => {
    const { userId } = currentUser(req);
    const { storeName } = req.validated?.body as { storeName?: string };
    res.json({ data: { approval: await service.approve(deps, userId, idOf(req), storeName) } });
  };

  const reject: RequestHandler = async (req, res) => {
    const { userId } = currentUser(req);
    const { reason } = req.validated?.body as { reason: string };
    res.json({ data: { rejection: await service.reject(deps, userId, idOf(req), reason) } });
  };

  return { apply, listMine, listForAdmin, approve, reject };
}
