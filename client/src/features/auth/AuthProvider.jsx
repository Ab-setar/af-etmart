import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { refreshSession } from '../../lib/api.js';
import {
  clearSession,
  getState,
  markAnonymous,
  readRefreshToken,
  setSession,
  setUser,
  subscribe,
} from '../../lib/session.js';
import * as authApi from './api.js';

const AuthContext = createContext(null);

let started = false;
// On page load: if a refresh token exists, get a new access token and load the user.
async function start() {
  if (started) return;
  started = true;
  if (!readRefreshToken()) return markAnonymous();
  try {
    await refreshSession();
    setUser((await authApi.me()).user);
  } catch {
    markAnonymous(); // a rejected token was already cleared; an offline one is kept
  }
}

export function AuthProvider({ children }) {
  const session = useSyncExternalStore(subscribe, getState);
  const queryClient = useQueryClient();

  useEffect(() => {
    start();
  }, []);

  const value = useMemo(
    () => ({
      status: session.status,
      user: session.user,
      login: async (input) => setSession(await authApi.login(input)),
      register: async (input) => setSession(await authApi.register(input)),
      logout: async () => {
        const token = readRefreshToken();
        clearSession();
        queryClient.clear(); // drop cached private data
        if (token) authApi.logout(token).catch(() => {});
      },
    }),
    [session.status, session.user, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
