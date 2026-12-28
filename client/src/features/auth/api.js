import { api } from '../../lib/api.js';

export const login = (input) => api('/auth/login', { method: 'POST', body: input });
export const register = (input) => api('/auth/register', { method: 'POST', body: input });
export const logout = (refreshToken) => api('/auth/logout', { method: 'POST', body: { refreshToken } });
export const me = () => api('/auth/me', { auth: true });
