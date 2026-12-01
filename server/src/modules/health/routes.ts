import { Router } from 'express';
import { createHealthController, type HealthDependencies } from './controller.ts';

export function createHealthRouter(dependencies: HealthDependencies) {
  const router = Router();
  router.get('/', createHealthController(dependencies));
  return router;
}
