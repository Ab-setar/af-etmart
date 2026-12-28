import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatDate, formatEtb } from '../../lib/format.js';
import { statusLabel } from './status.js';

const LIMIT = 10;

export default function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1);
  const query = useQuery({
    queryKey: ['orders', page],
    queryFn: ({ signal }) => api(`/orders?page=${page}&limit=${LIMIT}`, { auth: true, signal, meta: true }),
    placeholderData: keepPreviousData,
  });

  const goTo = (target) => {
    setSearchParams({ page: String(target) });
    window.scrollTo(0, 0);
  };

  if (query.isPending) return <p role="status">Loading your orders…</p>;
  if (query.isError) {
    return (
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
        <p>{query.error.message}</p>
        <button type="button" onClick={() => query.refetch()} className="mt-2 rounded bg-red-700 px-3 py-1 text-white">Try again</button>
      </div>
    );
  }

  const { orders, meta } = query.data;
  return (
    <section>
      <h1 className="text-2xl font-bold">My orders</h1>
      {orders.length === 0 && (
        <p className="mt-4">{page > 1 ? 'No more orders.' : 'You have not placed an order yet.'} <Link to="/" className="text-emerald-800 underline">Browse products</Link></p>
      )}
      <ul className="mt-4 space-y-3">
        {orders.map((order) => (
          <li key={order.id} className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link to={`/orders/${order.id}`} className="font-semibold text-emerald-800 underline">{order.orderNumber}</Link>
              <span className="text-sm text-slate-600">{formatDate(order.placedAt)}</span>
            </div>
            <p className="font-medium">{formatEtb(order.totalSantim)}</p>
            <ul className="mt-1 text-sm">
              {order.sellerOrders.map((part) => (
                <li key={part.id}>{part.storeName}: {statusLabel(part.status)}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {(page > 1 || meta?.hasMore) && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between">
          <button type="button" disabled={page <= 1} onClick={() => goTo(page - 1)} className="rounded border border-slate-300 px-4 py-2 disabled:opacity-50">Previous</button>
          <span>Page {page}</span>
          <button type="button" disabled={!meta?.hasMore} onClick={() => goTo(page + 1)} className="rounded border border-slate-300 px-4 py-2 disabled:opacity-50">Next</button>
        </nav>
      )}
    </section>
  );
}
