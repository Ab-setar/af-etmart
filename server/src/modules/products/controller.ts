import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/currentUser.ts';
import { validatedId } from '../../middleware/validated.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type {
  CreateProductInput,
  ImageInput,
  PublicListQuery,
  SellerListQuery,
  UpdateProductInput,
} from './schemas.ts';
import * as service from './service.ts';

export function createProductsController(deps: AuthDependencies) {
  const listPublic: RequestHandler = async (req, res) => {
    const query = req.validated?.query as PublicListQuery;
    const { products, hasMore } = await service.listPublic(deps, query);
    res.json({ data: { products }, meta: { page: query.page, limit: query.limit, hasMore } });
  };

  const getPublic: RequestHandler = async (req, res) => {
    res.json({ data: { product: await service.getPublic(deps, validatedId(req)) } });
  };

  const create: RequestHandler = async (req, res) => {
    const product = await service.createProduct(
      deps,
      currentUser(req).userId,
      req.validated?.body as CreateProductInput,
    );
    res.status(201).json({ data: { product } });
  };

  const listOwn: RequestHandler = async (req, res) => {
    const query = req.validated?.query as SellerListQuery;
    const { products, hasMore } = await service.listOwn(deps, currentUser(req).userId, query);
    res.json({ data: { products }, meta: { page: query.page, limit: query.limit, hasMore } });
  };

  const getOwn: RequestHandler = async (req, res) => {
    const product = await service.getOwn(deps, currentUser(req).userId, validatedId(req));
    res.json({ data: { product } });
  };

  const update: RequestHandler = async (req, res) => {
    const product = await service.updateProduct(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as UpdateProductInput,
    );
    res.json({ data: { product } });
  };

  const addImage: RequestHandler = async (req, res) => {
    const image = await service.addImage(
      deps,
      currentUser(req).userId,
      validatedId(req),
      req.validated?.body as ImageInput,
    );
    res.status(201).json({ data: { image } });
  };

  const deleteImage: RequestHandler = async (req, res) => {
    const { id, imageId } = req.validated?.params as { id: string; imageId: string };
    res.json({ data: await service.deleteImage(deps, currentUser(req).userId, id, imageId) });
  };

  const reorderImages: RequestHandler = async (req, res) => {
    const { imageIds } = req.validated?.body as { imageIds: string[] };
    const images = await service.reorderImages(
      deps,
      currentUser(req).userId,
      validatedId(req),
      imageIds,
    );
    res.json({ data: { images } });
  };

  const suspend: RequestHandler = async (req, res) => {
    const { reason } = req.validated?.body as { reason: string };
    res.json({
      data: await service.suspendProduct(deps, currentUser(req).userId, validatedId(req), reason),
    });
  };

  const reactivate: RequestHandler = async (req, res) => {
    res.json({
      data: await service.reactivateProduct(deps, currentUser(req).userId, validatedId(req)),
    });
  };

  return {
    listPublic,
    getPublic,
    create,
    listOwn,
    getOwn,
    update,
    addImage,
    deleteImage,
    reorderImages,
    suspend,
    reactivate,
  };
}
