import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { useCartMutation } from './hooks.js';

export default function AddToCart({ product }) {
  const { status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [quantity, setQuantity] = useState('1');
  const mutation = useCartMutation((count) =>
    api('/cart/items', { method: 'POST', auth: true, body: { productId: product.id, quantity: count } }),
  );

  if (!product.inStock) return null;

  const submit = (event) => {
    event.preventDefault();
    if (status !== 'authenticated') {
      navigate('/login', { state: { from: location.pathname } });
      return;
    }
    mutation.mutate(Number(quantity));
  };

  return (
    <form onSubmit={submit} className="mt-6 flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="qty" className="block text-sm font-medium">Quantity</label>
        <input id="qty" type="number" min="1" max={Math.min(99, product.stockQuantity)} step="1" required
          value={quantity} onChange={(event) => setQuantity(event.target.value)}
          className="mt-1 w-24 rounded-lg border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700" />
      </div>
      <button type="submit" disabled={mutation.isPending}
        className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
        {mutation.isPending ? 'Adding…' : 'Add to cart'}
      </button>
      <div role="status" className="basis-full text-sm">
        {mutation.isSuccess && <span className="text-emerald-800">Added. <Link to="/cart" className="underline">View cart</Link></span>}
        {mutation.isError && <span role="alert" className="text-red-700">{mutation.error.message}</span>}
      </div>
    </form>
  );
}
