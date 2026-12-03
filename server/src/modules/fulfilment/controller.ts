import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import { validatedId } from '../../middleware/validated.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type {
  CustomerCancelBody,
  OrdersQuery,
  ReasonBody,
  SellerStatusBody,
  UsersQuery,
} from './schemas.ts';
import * as service from './service.ts';

export function createFulfilmentController(deps: AuthDependencies) {
  const sellerList: RequestHandler = async (req, res) => {
    const query = req.validated?.query as OrdersQuery;
    const { orders, hasMore } = await service.sellerList(deps, currentUser(req).userId, query);
    res.json({ data: { orders }, meta: { page: query.page, limit: query.limit, hasMore } });
  };

  const sellerGet: RequestHandler = async (req, res) => {
    res.json({ data: { order: await service.sellerGet(deps, currentUser(req).userId, validatedId(req)) } });
  };

  const sellerStatus: RequestHandler = async (req, res) => {
    const order = await service.sellerChangeStatus(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as SellerStatusBody,
    );
    res.json({ data: { order } });
  };

  const customerCancel: RequestHandler = async (req, res) => {
    const order = await service.customerCancel(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as CustomerCancelBody,
    );
    res.json({ data: { order } });
  };

  const adminList: RequestHandler = async (req, res) => {
    const query = req.validated?.query as OrdersQuery;
    const { orders, hasMore } = await service.adminList(deps, query);
    res.json({ data: { orders }, meta: { page: query.page, limit: query.limit, hasMore } });
  };

  const adminGet: RequestHandler = async (req, res) => {
    res.json({ data: { order: await service.adminGet(deps, validatedId(req)) } });
  };

  const adminCancel: RequestHandler = async (req, res) => {
    const order = await service.adminCancel(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as ReasonBody,
    );
    res.json({ data: { order } });
  };

  const listUsers: RequestHandler = async (req, res) => {
    const query = req.validated?.query as UsersQuery;
    const { users, hasMore } = await service.listUsers(deps, query);
    res.json({ data: { users }, meta: { page: query.page, limit: query.limit, hasMore } });
  };

  const suspendUser: RequestHandler = async (req, res) => {
    const body = req.validated?.body as ReasonBody;
    const user = await service.setUserStatus(
      deps,
      currentUser(req).userId,
      validatedId(req),
      'suspended',
      body.reason,
    );
    res.json({ data: { user } });
  };

  const reactivateUser: RequestHandler = async (req, res) => {
    const user = await service.setUserStatus(
      deps,
      currentUser(req).userId,
      validatedId(req),
      'active',
      null,
    );
    res.json({ data: { user } });
  };

  return {
    sellerList,
    sellerGet,
    sellerStatus,
    customerCancel,
    adminList,
    adminGet,
    adminCancel,
    listUsers,
    suspendUser,
    reactivateUser,
  };
}
