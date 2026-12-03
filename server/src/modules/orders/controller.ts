import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import { validatedId } from '../../middleware/validated.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { CheckoutInput, ListQuery } from './schemas.ts';
import * as service from './service.ts';

export function createOrdersController(deps: AuthDependencies) {
  const checkout: RequestHandler = async (req, res) => {
    const { order, created } = await service.checkout(
      deps,
      currentUser(req).userId,
      req.validated?.body as CheckoutInput,
    );
    // 201 for a new order, 200 when a repeated request returns the existing one.
    res.status(created ? 201 : 200).json({ data: { order } });
  };

  const list: RequestHandler = async (req, res) => {
    const query = req.validated?.query as ListQuery;
    const { orders, hasMore } = await service.listOrders(deps, currentUser(req).userId, query);
    res.json({ data: { orders }, meta: { page: query.page, limit: query.limit, hasMore } });
  };

  const get: RequestHandler = async (req, res) => {
    res.json({ data: { order: await service.getOrder(deps, currentUser(req).userId, validatedId(req)) } });
  };

  return { checkout, list, get };
}
