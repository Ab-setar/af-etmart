// The only place that calls fetch. It adds the login token and refreshes it when needed.
import { clearSession, getState, readRefreshToken, setSession } from './session.js';

const BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message ?? 'Something went wrong');
    this.status = status;
    this.code = body?.error?.code ?? 'UNKNOWN';
    this.details = body?.error?.details ?? [];
  }
}

async function send(path, { method = 'GET', body, signal, token, meta } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      signal,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(0, { error: { code: 'NETWORK', message: 'Cannot reach the server' } });
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, json);
  // With meta: true the paging details come back too, as data.meta.
  return meta ? { ...json?.data, meta: json?.meta } : json?.data;
}

async function refreshNow() {
  // Read inside the lock: another tab may have just rotated the token.
  const refreshToken = readRefreshToken();
  if (!refreshToken) {
    clearSession();
    throw new ApiError(401, { error: { code: 'UNAUTHORIZED', message: 'Please sign in' } });
  }
  try {
    const { tokens } = await send('/auth/refresh', { method: 'POST', body: { refreshToken } });
    setSession({ tokens });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) clearSession();
    throw error;
  }
}

let refreshing = null; // one refresh at a time in this tab

export function refreshSession() {
  // The lock makes tabs take turns, so the backend never sees a token used twice.
  refreshing ??= (navigator.locks ? navigator.locks.request('af-refresh', refreshNow) : refreshNow()).finally(
    () => {
      refreshing = null;
    },
  );
  return refreshing;
}

export async function api(path, { auth = false, ...options } = {}) {
  if (!auth) return send(path, options);

  const { accessToken, expiresAt } = getState();
  if (!accessToken || expiresAt - Date.now() < 10_000) await refreshSession();

  try {
    return await send(path, { ...options, token: getState().accessToken });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    await refreshSession();
    return send(path, { ...options, token: getState().accessToken });
  }
}
