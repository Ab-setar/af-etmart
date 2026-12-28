import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatEtb } from '../../lib/format.js';
import { useCart } from '../cart/hooks.js';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const cartQuery = useCart();
  const addressesQuery = useQuery({
    queryKey: ['addresses'],
    queryFn: ({ signal }) => api('/addresses', { auth: true, signal }),
  });
  const [chosen, setChosen] = useState(null);
  // One key per address: a retry reuses it, so the same order can never be created twice.
  const keyRef = useRef({ addressId: null, key: null });

  const order = useMutation({
    mutationFn: ({ addressId, total }) => {
      if (keyRef.current.addressId !== addressId) {
        keyRef.current = { addressId, key: crypto.randomUUID() };
      }
      return api('/orders', {
        method: 'POST',
        auth: true,
        body: { addressId, idempotencyKey: keyRef.current.key, expectedTotalSantim: total },
      });
    },
    onSuccess: (data) => {
      keyRef.current = { addressId: null, key: null };
      queryClient.invalidateQueries({ queryKey: ['cart'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      navigate(`/orders/${data.order.id}`, { replace: true, state: { placed: true } });
    },
    // A conflict usually means the cart changed: show the new cart and total.
    onError: (error) => {
      if (error.status === 409) queryClient.invalidateQueries({ queryKey: ['cart'] });
    },
  });

  if (cartQuery.isPending || addressesQuery.isPending) return <p role="status">Loading…</p>;
  if (cartQuery.isError || addressesQuery.isError) {
    const error = cartQuery.error ?? addressesQuery.error;
    return (
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
        <p>{error.message}</p>
        <button type="button" onClick={() => { cartQuery.refetch(); addressesQuery.refetch(); }} className="mt-2 rounded bg-red-700 px-3 py-1 text-white">Try again</button>
      </div>
    );
  }

  const { sellers, totals } = cartQuery.data.cart;
  if (sellers.length === 0) {
    return (
      <section>
        <h1 className="text-2xl font-bold">Checkout</h1>
        <p className="mt-4">Your cart is empty.</p>
        <Link to="/" className="text-emerald-800 underline">Browse products</Link>
      </section>
    );
  }

  const addresses = addressesQuery.data.addresses;
  const selectedId = chosen ?? (addresses.find((a) => a.isDefault) ?? addresses[0])?.id;
  const hasIssue = sellers.some((seller) => seller.items.some((item) => item.issue));
  const canOrder = Boolean(selectedId) && !hasIssue && totals.totalSantim > 0 && !order.isPending;

  return (
    <section>
      <h1 className="text-2xl font-bold">Checkout</h1>

      <h2 className="mt-6 text-lg font-semibold">Delivery address</h2>
      {addresses.length === 0 ? (
        <p className="mt-2">
          You have no saved address. <Link to="/account/addresses" className="text-emerald-800 underline">Add one</Link>, then come back.
        </p>
      ) : (
        <fieldset className="mt-2 space-y-2">
          <legend className="sr-only">Choose a delivery address</legend>
          {addresses.map((address) => (
            <label key={address.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input type="radio" name="address" value={address.id} checked={selectedId === address.id} onChange={() => setChosen(address.id)} className="mt-1" />
              <span>
                <span className="block font-medium">{address.recipientName}</span>
                <span className="block">{[address.houseNumber, address.subcity, address.city].filter(Boolean).join(', ')}</span>
                <span className="block text-sm text-slate-600">Near {address.landmark}. Phone {address.phone}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <h2 className="mt-6 text-lg font-semibold">Your order</h2>
      <ul className="mt-2 space-y-3">
        {sellers.map((seller) => (
          <li key={seller.store.id} className="rounded-lg border border-slate-200 p-3">
            <p className="font-medium">{seller.store.storeName}</p>
            <ul className="text-sm">
              {seller.items.map((item) => (
                <li key={item.productId}>
                  {item.quantity} × {item.name} — {formatEtb(item.lineTotalSantim)}
                  {item.issue && <span className="ml-2 font-medium text-red-700">(not available as requested)</span>}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm">Delivery: {formatEtb(seller.deliveryFeeSantim)}</p>
          </li>
        ))}
      </ul>
      {hasIssue && (
        <p role="alert" className="mt-2 text-red-700">
          Some items cannot be ordered. <Link to="/cart" className="underline">Fix your cart</Link> first.
        </p>
      )}

      <p className="mt-4 text-right text-xl font-bold">Total: {formatEtb(totals.totalSantim)}</p>
      <p className="text-right text-sm text-slate-600">Pay cash on delivery. Delivery in Addis Ababa only.</p>

      {order.isError && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
          {order.error.message}
          {order.error.status === 409 && ' Your cart was refreshed. Please check the total and try again.'}
        </p>
      )}
      <button type="button" disabled={!canOrder} onClick={() => order.mutate({ addressId: selectedId, total: totals.totalSantim })}
        className="mt-4 w-full rounded-lg bg-emerald-700 px-4 py-3 font-medium text-white disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
        {order.isPending ? 'Placing your order…' : 'Place order (cash on delivery)'}
      </button>
    </section>
  );
}
