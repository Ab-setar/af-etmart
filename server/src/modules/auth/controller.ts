import type { RequestHandler } from 'express';
import { unauthorizedError } from '../../lib/errors.ts';
import type { LoginInput, RegisterInput } from './schemas.ts';
import * as service from './service.ts';
import type { AuthDependencies } from './service.ts';

export function createAuthController(deps: AuthDependencies) {
  const register: RequestHandler = async (req, res) => {
    const result = await service.register(deps, req.validated?.body as RegisterInput);
    res.status(201).json({ data: result });
  };

  const login: RequestHandler = async (req, res) => {
    const result = await service.login(deps, req.validated?.body as LoginInput);
    res.json({ data: result });
  };

  const refresh: RequestHandler = async (req, res) => {
    const { refreshToken } = req.validated?.body as { refreshToken: string };
    res.json({ data: { tokens: await service.refresh(deps, refreshToken) } });
  };

  const logout: RequestHandler = async (req, res) => {
    const { refreshToken } = req.validated?.body as { refreshToken: string };
    await service.logout(deps, refreshToken);
    res.json({ data: { loggedOut: true } });
  };

  const me: RequestHandler = async (req, res) => {
    if (!req.auth) throw unauthorizedError();
    res.json({ data: { user: await service.getProfile(deps, req.auth.userId) } });
  };

  return { register, login, refresh, logout, me };
}
