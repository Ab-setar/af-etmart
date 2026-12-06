import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { AddItemInput } from './schemas.ts';
import * as service from './service.ts';

const productIdOf = (req: Parameters<RequestHandler>[0]) =>
  (req.validated?.params as { productId: string }).productId;

export function createCartController(deps: AuthDependencies) {
  const view: RequestHandler = async (req, res) => {
    res.json({ data: { cart: await service.view(deps, currentUser(req).userId) } });
  };

  const addItem: RequestHandler = async (req, res) => {
    const cart = await service.addItem(
      deps,
      currentUser(req).userId,
      req.validated?.body as AddItemInput,
    );
    res.json({ data: { cart } });
  };

  const setQuantity: RequestHandler = async (req, res) => {
    const { quantity } = req.validated?.body as { quantity: number };
    const cart = await service.setQuantity(deps, currentUser(req).userId, productIdOf(req), quantity);
    res.json({ data: { cart } });
  };

  const removeItem: RequestHandler = async (req, res) => {
    const cart = await service.removeItem(deps, currentUser(req).userId, productIdOf(req));
    res.json({ data: { cart } });
  };

  const clear: RequestHandler = async (req, res) => {
    res.json({ data: { cart: await service.clear(deps, currentUser(req).userId) } });
  };

  return { view, addItem, setQuantity, removeItem, clear };
}
