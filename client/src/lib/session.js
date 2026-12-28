// Holds the login. The refresh token is kept in localStorage so a reload keeps people
// signed in. The short-lived access token and the user stay in memory only.
const REFRESH_KEY = 'af.refreshToken';
const SIGNED_OUT = { status: 'anonymous', user: null, accessToken: null, expiresAt: 0 };

let state = { status: 'loading', user: null, accessToken: null, expiresAt: 0 };
let memoryToken = null; // only used when the browser blocks localStorage
const listeners = new Set();

function update(next) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getState = () => state;

export function readRefreshToken() {
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return memoryToken;
  }
}

function storeRefreshToken(token) {
  memoryToken = token;
  try {
    if (token) localStorage.setItem(REFRESH_KEY, token);
    else localStorage.removeItem(REFRESH_KEY);
  } catch {
    // Storage is blocked: the login lasts until this page closes.
  }
}

export function setSession({ user, tokens }) {
  storeRefreshToken(tokens.refreshToken);
  update({
    status: 'authenticated',
    user: user ?? state.user,
    accessToken: tokens.accessToken,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  });
}

export const setUser = (user) => update({ user });
export function clearSession() {
  storeRefreshToken(null);
  update(SIGNED_OUT);
}
// No usable login right now, but the stored token is kept (for example when offline).
export const markAnonymous = () => update(SIGNED_OUT);

// Another tab signed out: forget the login here too.
window.addEventListener('storage', (event) => {
  if (event.key === REFRESH_KEY && event.newValue === null) {
    memoryToken = null;
    update(SIGNED_OUT);
  }
});
