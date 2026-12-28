import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatEtb } from '../../lib/format.js';
import { useCart, useCartMutation } from './hooks.js';

const ISSUES = {
  unavailable: 'No longer available. It is not counted in the total.',
  insufficient_stock: (item) => `Only ${item.stockQuantity} in stock. It is not counted in the total.`,
};

function Row({ item }) {
  const [quantity, setQuantity] = useState(String(item.quantity));
  const update = useCartMutation((count) =>
    api(`/cart/items/${item.productId}`, { method: 'PATCH', auth: true, body: { quantity: count } }),
  );
  const remove = useCartMutation(() => api(`/cart/items/${item.productId}`, { method: 'DELETE', auth: true }));
  const busy = update.isPending || remove.isPending;
  const error = update.error ?? remove.error;
  const issue = item.issue && (typeof ISSUES[item.issue] === 'function' ? ISSUES[item.issue](item) : ISSUES[item.issue]);

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div>
        <Link to={`/products/${item.productId}`} className="font-medium text-emerald-800 underline">{item.name}</Link>
        <p className="text-sm text-slate-600">{formatEtb(item.unitPriceSantim)} each</p>
        {issue && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{issue}</p>}
        {error && <p role="alert" className="mt-1 text-sm text-red-700">{error.message}</p>}
      </div>
      <div className="flex items-end gap-2">
        <form onSubmit={(event) => { event.preventDefault(); update.mutate(Number(quantity)); }} className="flex items-end gap-2">
          <div>
            <label htmlFor={`q-${item.productId}`} className="block text-sm">Quantity</label>
            <input id={`q-${item.productId}`} type="number" min="1" max="99" step="1" required value={quantity}
              onChange={(event) => setQuantity(event.target.value)} className="w-20 rounded border border-slate-300 px-2 py-1" />
          </div>
          <button type="submit" disabled={busy || Number(quantity) === item.quantity} className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50">Update</button>
        </form>
        <button type="button" disabled={busy} onClick={() => remove.mutate()} className="rounded border border-red-300 px-3 py-1 text-red-800 disabled:opacity-50">Remove</button>
      </div>
      <p className="basis-full text-right font-medium">{formatEtb(item.lineTotalSantim)}</p>
    </li>
  );
}

export default function CartPage() {
  const { data, isPending, isError, error, refetch } = useCart();
  const clear = useCartMutation(() => api('/cart', { method: 'DELETE', auth: true }));

  if (isPending) return <p role="status">Loading your cart…</p>;
  if (isError) {
    return (
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
        <p>{error.message}</p>
        <button type="button" onClick={() => refetch()} className="mt-2 rounded bg-red-700 px-3 py-1 text-white">Try again</button>
      </div>
    );
  }

  const { sellers, totals } = data.cart;
  if (sellers.length === 0) {
    return (
      <section>
        <h1 className="text-2xl font-bold">Your cart</h1>
        <p className="mt-4">Your cart is empty.</p>
        <Link to="/" className="mt-2 inline-block text-emerald-800 underline">Browse products</Link>
      </section>
    );
  }

  return (
    <section>
      <h1 className="text-2xl font-bold">Your cart</h1>
      <div className="mt-4 space-y-6">
        {sellers.map((seller) => (
          <div key={seller.store.id} className="rounded-lg border border-slate-200 p-4">
            <h2 className="font-semibold">
              <Link to={`/stores/${seller.store.slug}`} className="underline">{seller.store.storeName}</Link>
            </h2>
            <ul className="divide-y divide-slate-200">
              {seller.items.map((item) => (
                <Row key={`${item.productId}-${item.quantity}`} item={item} />
              ))}
            </ul>
            <dl className="mt-2 space-y-1 text-right text-sm">
              <div><dt className="inline">Items: </dt><dd className="inline">{formatEtb(seller.subtotalSantim)}</dd></div>
              <div><dt className="inline">Delivery: </dt><dd className="inline">{formatEtb(seller.deliveryFeeSantim)}</dd></div>
            </dl>
          </div>
        ))}
      </div>

      <dl className="mt-6 space-y-1 text-right">
        <div><dt className="inline">Items total: </dt><dd className="inline">{formatEtb(totals.itemsTotalSantim)}</dd></div>
        <div><dt className="inline">Delivery total: </dt><dd className="inline">{formatEtb(totals.deliveryTotalSantim)}</dd></div>
        <div className="text-xl font-bold"><dt className="inline">Total: </dt><dd className="inline">{formatEtb(totals.totalSantim)}</dd></div>
      </dl>
      <p className="mt-1 text-right text-sm text-slate-600">Pay cash on delivery. Delivery in Addis Ababa only.</p>

      <div className="mt-4 flex items-center justify-between">
        <button type="button" disabled={clear.isPending} onClick={() => clear.mutate()} className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50">Clear cart</button>
        <button type="button" disabled className="rounded-lg bg-slate-300 px-4 py-2 font-medium text-slate-700">Checkout comes in the next batch</button>
      </div>
    </section>
  );
}
