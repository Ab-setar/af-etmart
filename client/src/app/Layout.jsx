import { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthProvider.jsx';
import { countItems, useCart } from '../features/cart/hooks.js';

const TITLES = [
  ['/cart', 'Cart'],
  ['/checkout', 'Checkout'],
  ['/orders', 'My orders'],
  ['/account', 'My account'],
  ['/login', 'Log in'],
  ['/register', 'Register'],
  ['/products/', 'Product'],
  ['/stores/', 'Store'],
];

export default function Layout() {
  const { status, user, logout } = useAuth();
  const signedIn = status === 'authenticated' && user;
  const cart = useCart();
  const count = countItems(cart.data?.cart);
  const { pathname } = useLocation();

  // Each page gets its own browser-tab title, which screen readers announce.
  useEffect(() => {
    const match = TITLES.find(([prefix]) => pathname.startsWith(prefix));
    document.title = match ? `${match[1]} | AF-EtMart` : 'AF-EtMart';
  }, [pathname]);

  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-slate-200">
        <nav aria-label="Main" className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
          <Link to="/" className="text-xl font-bold text-emerald-800">AF-EtMart</Link>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {signedIn ? (
              <>
                <Link to="/cart" className="underline">Cart{count > 0 ? ` (${count})` : ''}</Link>
                <Link to="/orders" className="underline">Orders</Link>
                <Link to="/account" className="underline">{user.fullName}</Link>
                <button type="button" onClick={() => logout()} className="rounded border border-slate-300 px-3 py-1">
                  Log out
                </button>
              </>
            ) : status === 'loading' ? null : (
              <>
                <Link to="/login" className="underline">Log in</Link>
                <Link to="/register" className="rounded bg-emerald-700 px-3 py-1 text-white">Register</Link>
              </>
            )}
          </div>
        </nav>
      </header>
      <main id="content" className="mx-auto max-w-5xl p-4">
        <Outlet />
      </main>
    </>
  );
}
