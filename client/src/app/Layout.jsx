import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthProvider.jsx';
import { countItems, useCart } from '../features/cart/hooks.js';

export default function Layout() {
  const { status, user, logout } = useAuth();
  const signedIn = status === 'authenticated' && user;
  const cart = useCart();
  const count = countItems(cart.data?.cart);

  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-slate-200">
        <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center justify-between gap-4 p-4">
          <Link to="/" className="text-xl font-bold text-emerald-800">AF-EtMart</Link>
          <div className="flex items-center gap-4">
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
