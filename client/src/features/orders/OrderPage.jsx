import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatEtb } from '../../lib/format.js';
import { statusLabel } from './status.js';

export default function OrderPage() {
  const { id } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['order', id],
    queryFn: ({ signal }) => api(`/orders/${encodeURIComponent(id)}`, { auth: true, signal }),
  });
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', auth: true, body: {} }),
    onSuccess: (data) => {
      queryClient.setQueryData(['order', id], data);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });

  if (query.isPending) return <p role="status">Loading…</p>;
  if (query.isError) {
    return (
      <div role="alert">
        <p>{query.error.status === 404 || query.error.status === 422 ? 'This order was not found.' : query.error.message}</p>
        <Link to="/orders" className="text-emerald-800 underline">Back to my orders</Link>
      </div>
    );
  }

  const { order } = query.data;
  const canCancel = order.sellerOrders.some((part) => part.status === 'pending');
  const { address } = order;

  return (
    <article>
      {location.state?.placed && (
        <p role="status" className="mb-4 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
          Thank you! Your order was placed. Please pay in cash when it arrives.
        </p>
      )}
      <h1 className="text-2xl font-bold">Order {order.orderNumber}</h1>
      <p className="text-sm text-slate-600">Placed {formatDate(order.placedAt)}. Payment: cash on delivery.</p>

      <p className="mt-4">
        <span className="font-medium">Deliver to:</span> {address.recipientName}, {[address.houseNumber, address.subcity, address.city].filter(Boolean).join(', ')}. Near {address.landmark}. Phone {address.phone}
      </p>

      <div className="mt-6 space-y-4">
        {order.sellerOrders.map((part) => (
          <section key={part.id} className="rounded-lg border border-slate-200 p-4">
            <h2 className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
              <Link to={`/stores/${part.store.slug}`} className="underline">{part.store.storeName}</Link>
              <span className="text-sm font-medium">{statusLabel(part.status)}</span>
            </h2>
            {part.statusReason && <p className="mt-1 text-sm">Reason: {part.statusReason}</p>}
            <ul className="mt-2 text-sm">
              {part.items.map((item) => (
                <li key={item.productId}>{item.quantity} × {item.productName} — {formatEtb(item.lineTotalSantim)}</li>
              ))}
            </ul>
            <p className="mt-1 text-sm">Delivery: {formatEtb(part.deliveryFeeSantim)}. Part total: <span className="font-medium">{formatEtb(part.totalSantim)}</span></p>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer">History</summary>
              <ul className="mt-1 space-y-1">
                {part.history.map((entry) => (
                  <li key={`${entry.toStatus}-${entry.createdAt}`}>{formatDate(entry.createdAt)}: {statusLabel(entry.toStatus)}{entry.note ? ` (${entry.note})` : ''}</li>
                ))}
              </ul>
            </details>
          </section>
        ))}
      </div>

      <p className="mt-4 text-right text-xl font-bold">Total: {formatEtb(order.totalSantim)}</p>

      {canCancel && (
        <div className="mt-4">
          {cancel.isError && <p role="alert" className="mb-2 text-red-700">{cancel.error.message}</p>}
          <button type="button" disabled={cancel.isPending}
            onClick={() => { if (window.confirm('Cancel the parts of this order that no seller has confirmed yet?')) cancel.mutate(); }}
            className="rounded-lg border border-red-300 px-4 py-2 font-medium text-red-800 disabled:opacity-60">
            {cancel.isPending ? 'Cancelling…' : 'Cancel unconfirmed items'}
          </button>
        </div>
      )}
    </article>
  );
}
